const express = require('express');
const User = require('../models/User');
const Booking = require('../models/Booking');
const { authenticate, requireRole } = require('../middleware/auth');
const { emitBookingUpdate } = require('../utils/bookingPresenter');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

// GET /api/admin/overview
router.get('/overview', async (_req, res) => {
  try {
    const [technicians, bookings] = await Promise.all([
      User.find({ role: 'technician' }).sort({ isVerified: 1, createdAt: -1 }),
      Booking.find({})
        .populate('homeownerId', 'name email phone subscriptionPlan addressLabel')
        .populate('technicianId', 'name email phone tradeRole ratingAverage completedJobsCount')
        .populate('serviceId')
        .sort({ createdAt: -1 }),
    ]);

    const cleanBookings = bookings.map((b) => {
      const obj = b.toObject();
      delete obj.otpHash;
      delete obj.otpPlainForOwner;
      return obj;
    });

    const stats = {
      totalBookings: cleanBookings.length,
      completedJobs: cleanBookings.filter((b) => b.status === 'COMPLETED').length,
      activeJobs: cleanBookings.filter((b) =>
        ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'].includes(b.status)
      ).length,
      disputeCount: cleanBookings.filter((b) => b.status === 'OTP_DISPUTE_HOLD').length,
      pendingKycCount: technicians.filter((t) => !t.isVerified).length,
      heldEscrowAmount: cleanBookings
        .filter((b) => b.paymentStatus === 'HELD_IN_ESCROW' || b.paymentStatus === 'DISPUTE_FROZEN')
        .reduce((sum, b) => sum + (b.totalAmount || 0), 0),
      releasedPayoutAmount: cleanBookings
        .filter((b) => b.paymentStatus === 'RELEASED_TO_TECH')
        .reduce((sum, b) => sum + (b.totalAmount || 0), 0),
    };

    const disputes = cleanBookings.filter(
      (b) => b.status === 'OTP_DISPUTE_HOLD' || b.ratingQuarantined || b.scopeRefusalFlag
    );

    return res.json({ stats, technicians, disputes, bookings: cleanBookings });
  } catch (err) {
    console.error('[Admin Overview Error]', err);
    return res.status(500).json({ message: 'Failed to load admin overview' });
  }
});

// PATCH /api/admin/technicians/:id/verify
router.patch('/technicians/:id/verify', async (req, res) => {
  try {
    const tech = await User.findOne({ _id: req.params.id, role: 'technician' });
    if (!tech) return res.status(404).json({ message: 'Technician not found' });

    tech.isVerified = req.body.isVerified !== undefined ? Boolean(req.body.isVerified) : true;
    await tech.save();

    const cleanTech = tech.toObject();
    delete cleanTech.password;

    const io = req.app.get('io');
    if (io) {
      io.to(`user_${tech._id.toString()}`).emit('user_updated', cleanTech);
      io.to('role_admin').emit('admin_kyc_update', {
        type: 'KYC_STATUS_CHANGED',
        technician: cleanTech,
      });
    }

    return res.json({ technician: cleanTech });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to update KYC verification' });
  }
});

// PATCH /api/admin/bookings/:id/resolve-dispute
router.patch('/bookings/:id/resolve-dispute', async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (booking.status !== 'OTP_DISPUTE_HOLD') {
      return res.status(400).json({ message: 'Booking is not currently in OTP dispute hold.' });
    }

    const note =
      (req.body.note || '').trim() ||
      'Manager verified Before & After photo evidence. Scope honored; payout released to worker.';

    booking.status = 'COMPLETED';
    booking.completedAt = new Date();
    booking.paymentStatus = 'RELEASED_TO_TECH';
    booking.otpPlainForOwner = null;
    booking.otpHash = null;
    booking.otpInvalidated = true;
    booking.locationSharingActive = false;
    booking.userLiveLocation = undefined;
    booking.disputeResolvedNote = note;
    if (booking.rating !== null && booking.rating < 3) {
      booking.ratingQuarantined = true;
    }
    booking.timeline.push({
      label: `Manager audited photos & released ₹${booking.totalAmount} payout to worker`,
    });
    await booking.save();

    if (booking.technicianId) {
      await User.findByIdAndUpdate(booking.technicianId, { $inc: { completedJobsCount: 1 } });
    }

    const io = req.app.get('io');
    await emitBookingUpdate(io, booking._id);

    return res.json({ booking });
  } catch (err) {
    console.error('[Resolve Dispute Error]', err);
    return res.status(500).json({ message: 'Failed to resolve dispute' });
  }
});

module.exports = router;
