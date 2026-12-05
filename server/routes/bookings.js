const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ServiceCatalog = require('../models/ServiceCatalog');
const Booking = require('../models/Booking');
const { authenticate, requireRole } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { haversineDistanceMeters } = require('../utils/geo');
const { formatBookingForViewer, emitBookingUpdate } = require('../utils/bookingPresenter');

const router = express.Router();

const MAX_DISPATCH_METERS = 15000;

// GET /api/bookings/check-nearby?tradeRole=PLUMBING&lat=...&lng=...
router.get('/check-nearby', authenticate, async (req, res) => {
  try {
    const tradeRole = req.query.tradeRole;
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!tradeRole || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ message: 'tradeRole, lat, and lng are required.' });
    }

    const allTechs = await User.find({
      role: 'technician',
      tradeRole,
      isVerified: true,
      isOnline: true,
    }).select('name phone tradeRole ratingAverage completedJobsCount addressLabel location isVerified isOnline');

    const withDist = allTechs
      .map((t) => ({
        _id: t._id,
        name: t.name,
        phone: t.phone,
        tradeRole: t.tradeRole,
        ratingAverage: t.ratingAverage,
        completedJobsCount: t.completedJobsCount,
        addressLabel: t.addressLabel,
        location: t.location,
        distanceMeters: haversineDistanceMeters(t.location.coordinates, [lng, lat]),
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters);

    const nearbyWorkers = withDist.filter((t) => t.distanceMeters <= MAX_DISPATCH_METERS);
    const nearestDistanceMeters = withDist[0]?.distanceMeters ?? null;

    return res.json({
      nearbyWorkers,
      withinRangeCount: nearbyWorkers.length,
      nearestDistanceMeters,
      maxDistanceMeters: MAX_DISPATCH_METERS,
    });
  } catch (err) {
    console.error('[Check Nearby Error]', err);
    return res.status(500).json({ message: 'Failed to check nearby workers' });
  }
});

// GET /api/bookings
router.get('/', authenticate, async (req, res) => {
  try {
    if (req.user.role === 'homeowner') {
      const docs = await Booking.find({ homeownerId: req.user._id })
        .select('+otpPlainForOwner')
        .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
        .populate('technicianId', 'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location')
        .populate('preferredTechnicianId', 'name tradeRole ratingAverage completedJobsCount addressLabel')
        .populate('serviceId')
        .sort({ createdAt: -1 });

      const bookings = docs.map((d) => {
        const obj = d.toObject();
        delete obj.otpHash;
        return obj;
      });
      return res.json({ bookings });
    }

    if (req.user.role === 'technician') {
      const assignedDocs = await Booking.find({ technicianId: req.user._id })
        .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
        .populate('technicianId', 'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location')
        .populate('serviceId')
        .sort({ createdAt: -1 });

      let availableJobs = [];
      if (req.user.isVerified && req.user.isOnline && req.user.tradeRole !== 'NONE') {
        const nearbyDocs = await Booking.find({
          status: 'REQUESTED',
          tradeRole: req.user.tradeRole,
          $or: [{ preferredTechnicianId: null }, { preferredTechnicianId: req.user._id }],
          serviceLocation: {
            $near: {
              $geometry: {
                type: 'Point',
                coordinates: req.user.location.coordinates,
              },
              $maxDistance: MAX_DISPATCH_METERS,
            },
          },
        })
          .populate('homeownerId', 'name phone addressLabel location')
          .populate('preferredTechnicianId', 'name tradeRole')
          .populate('serviceId');

        availableJobs = nearbyDocs.map((d) => {
          const obj = d.toObject();
          delete obj.otpHash;
          delete obj.otpPlainForOwner;
          obj.distanceMeters = haversineDistanceMeters(
            req.user.location.coordinates,
            obj.serviceLocation.coordinates
          );
          return obj;
        });
      }

      const assignedBookings = assignedDocs.map((d) => {
        const obj = d.toObject();
        delete obj.otpHash;
        delete obj.otpPlainForOwner;
        return obj;
      });

      return res.json({ assignedBookings, availableJobs });
    }

    // Admin
    const allDocs = await Booking.find({})
      .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
      .populate('technicianId', 'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location')
      .populate('serviceId')
      .sort({ createdAt: -1 });

    const bookings = allDocs.map((d) => {
      const obj = d.toObject();
      delete obj.otpHash;
      delete obj.otpPlainForOwner;
      return obj;
    });
    return res.json({ bookings });
  } catch (err) {
    console.error('[GET Bookings Error]', err);
    return res.status(500).json({ message: 'Failed to load bookings' });
  }
});

// POST /api/bookings — Geo-Radar Matching + Proximity Check + Optional Specific Worker Booking
router.post('/', authenticate, requireRole('homeowner'), async (req, res) => {
  try {
    const { serviceId, address, lat, lng, scopeAccepted, preferredTechnicianId } = req.body;

    if (!scopeAccepted) {
      return res.status(400).json({
        message: 'You must tick the Scope-Lock agreement confirming the worker will only perform the booked task.',
      });
    }

    const service = await ServiceCatalog.findById(serviceId);
    if (!service) {
      return res.status(404).json({ message: 'Selected repair service not found.' });
    }

    const coords = [
      Number.isFinite(Number(lng)) ? Number(lng) : req.user.location.coordinates[0],
      Number.isFinite(Number(lat)) ? Number(lat) : req.user.location.coordinates[1],
    ];
    const cleanAddress = (address || req.user.addressLabel || 'Jaipur, Rajasthan').trim();

    // Enforce proximity check before booking so distant mismatches never happen
    const allTradeTechs = await User.find({
      role: 'technician',
      tradeRole: service.tradeRole,
      isVerified: true,
      isOnline: true,
    }).select('_id name location');

    const nearbyTechs = allTradeTechs.filter(
      (t) => haversineDistanceMeters(t.location.coordinates, coords) <= MAX_DISPATCH_METERS
    );

    if (nearbyTechs.length === 0) {
      const nearestMeters = allTradeTechs
        .map((t) => haversineDistanceMeters(t.location.coordinates, coords))
        .sort((a, b) => a - b)[0];
      const distText = Number.isFinite(nearestMeters)
        ? `Nearest verified worker is ${(nearestMeters / 1000).toFixed(1)} km away (limit: 15 km).`
        : 'No verified online workers are currently available in this trade (check Manager KYC or worker Online status).';
      return res.status(400).json({
        message: `Cannot book: No verified ${service.tradeRole} worker is nearby your location. ${distText}`,
      });
    }

    let chosenTech = null;
    if (preferredTechnicianId) {
      chosenTech = nearbyTechs.find((t) => t._id.toString() === String(preferredTechnicianId));
      if (!chosenTech) {
        return res.status(400).json({
          message: 'The selected worker is either offline, unverified, or more than 15 km away from your location.',
        });
      }
    }

    const basePrice = service.fixedPrice;
    const isPro = req.user.subscriptionPlan === 'preventive_pro';
    const discountAmount = isPro ? Math.round(basePrice * 0.15) : 0;
    const totalAmount = basePrice - discountAmount;

    const otpPlain = String(Math.floor(1000 + Math.random() * 9000));
    const otpHash = await bcrypt.hash(otpPlain, 8);

    const booking = await Booking.create({
      homeownerId: req.user._id,
      preferredTechnicianId: chosenTech ? chosenTech._id : null,
      serviceId: service._id,
      tradeRole: service.tradeRole,
      serviceLocation: {
        type: 'Point',
        coordinates: coords,
        address: cleanAddress,
      },
      status: 'REQUESTED',
      scopeAcceptedByCustomer: true,
      basePrice,
      discountAmount,
      approvedAddOns: [],
      pendingAddOn: null,
      totalAmount,
      paymentStatus: 'HELD_IN_ESCROW',
      otpHash,
      otpPlainForOwner: otpPlain,
      timeline: [
        {
          label: chosenTech
            ? `Booked specifically for ${chosenTech.name} (₹${totalAmount} held in escrow)`
            : `Booking placed for nearby workers (₹${totalAmount} held in escrow)`,
        },
      ],
    });

    const io = req.app.get('io');
    const formattedForOwner = await formatBookingForViewer(booking._id, req.user);
    const alertPayload = { ...formattedForOwner };
    delete alertPayload.otpPlainForOwner;

    const targetTechs = chosenTech ? [chosenTech] : nearbyTechs;
    if (io) {
      for (const tech of targetTechs) {
        const dist = haversineDistanceMeters(tech.location.coordinates, coords);
        io.to(`user_${tech._id.toString()}`).emit('new_job_alert', {
          ...alertPayload,
          distanceMeters: dist,
        });
      }
      io.to('role_admin').emit('booking_updated', alertPayload);
    }

    return res.status(201).json({
      booking: formattedForOwner,
      matchedTechniciansCount: targetTechs.length,
    });
  } catch (err) {
    console.error('[Create Booking Error]', err);
    return res.status(500).json({ message: 'Could not create booking' });
  }
});

// PATCH /api/bookings/:id/accept — Atomic First-Click Job Lock + 15km Proximity Check
router.patch('/:id/accept', authenticate, requireRole('technician'), async (req, res) => {
  try {
    if (!req.user.isVerified) {
      return res.status(403).json({
        message: 'Your KYC verification is pending Manager approval before you can accept jobs.',
      });
    }
    if (!req.user.isOnline) {
      return res.status(400).json({ message: 'Switch to Online mode before accepting jobs.' });
    }

    const preCheck = await Booking.findById(req.params.id);
    if (preCheck && preCheck.status === 'REQUESTED') {
      if (preCheck.preferredTechnicianId && String(preCheck.preferredTechnicianId) !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Customer specifically booked another nearby worker for this job.' });
      }
      const dist = haversineDistanceMeters(
        req.user.location.coordinates,
        preCheck.serviceLocation.coordinates
      );
      if (dist > MAX_DISPATCH_METERS) {
        return res.status(400).json({
          message: `Proximity check failed: This customer is ${(dist / 1000).toFixed(1)} km away (must be within 15 km).`,
        });
      }
    }

    const updated = await Booking.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'REQUESTED',
        tradeRole: req.user.tradeRole,
        $or: [{ preferredTechnicianId: null }, { preferredTechnicianId: req.user._id }],
      },
      {
        $set: { status: 'ASSIGNED', technicianId: req.user._id },
        $push: { timeline: { label: `Accepted by ${req.user.name} (atomic lock)` } },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        message: 'Too late! This job was already claimed by another verified worker or cancelled.',
      });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(`trade_${req.user.tradeRole}`).emit('job_claimed', {
        bookingId: updated._id.toString(),
        claimedBy: req.user._id.toString(),
      });
      await emitBookingUpdate(io, updated._id);
    }

    const formatted = await formatBookingForViewer(updated._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[Accept Booking Error]', err);
    return res.status(500).json({ message: 'Failed to accept job' });
  }
});

// PATCH /api/bookings/:id/arrive — Geofence Arrival Gate (<=100m or demoBypass)
router.patch('/:id/arrive', authenticate, requireRole('technician'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.technicianId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You are not assigned to this booking.' });
    }
    if (booking.status !== 'ASSIGNED') {
      return res.status(400).json({ message: `Cannot mark arrival from status ${booking.status}.` });
    }

    const { lat, lng, demoBypass } = req.body || {};
    let techCoords = req.user.location.coordinates;

    if (demoBypass) {
      // Simulate worker driving right up to the customer's doorstep (~12m away)
      const [custLng, custLat] = booking.serviceLocation.coordinates;
      techCoords = [custLng + 0.0001, custLat + 0.00008];
      req.user.location = { type: 'Point', coordinates: techCoords };
      await req.user.save();
    } else if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
      techCoords = [Number(lng), Number(lat)];
      req.user.location = { type: 'Point', coordinates: techCoords };
      await req.user.save();
    }

    const distanceMeters = haversineDistanceMeters(techCoords, booking.serviceLocation.coordinates);
    if (!demoBypass && distanceMeters > 100) {
      return res.status(400).json({
        message: `Geofence blocked: You are ${distanceMeters}m away from the customer's house (must be within 100m). Use "Pretend I Am at the Door" to test on laptop.`,
        distanceMeters,
      });
    }

    booking.status = 'ARRIVED';
    booking.timeline.push({
      label: demoBypass
        ? 'Technician arrived at doorstep (Doorstep GPS simulated)'
        : `Technician arrived within ${distanceMeters}m geofence`,
    });
    await booking.save();

    const io = req.app.get('io');
    if (io) {
      io.to(`user_${booking.homeownerId.toString()}`).emit('location_update', {
        bookingId: booking._id.toString(),
        technicianId: req.user._id.toString(),
        coordinates: techCoords,
      });
      await emitBookingUpdate(io, booking._id);
    }

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted, distanceMeters });
  } catch (err) {
    console.error('[Arrive Error]', err);
    return res.status(500).json({ message: 'Failed to mark arrival' });
  }
});

// POST /api/bookings/:id/before-photo — Mandatory Before-Photo Gate
router.post(
  '/:id/before-photo',
  authenticate,
  requireRole('technician'),
  upload.single('photo'),
  async (req, res) => {
    try {
      const booking = await Booking.findById(req.params.id);
      if (!booking) return res.status(404).json({ message: 'Booking not found' });
      if (String(booking.technicianId) !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Not assigned to this booking.' });
      }
      if (booking.status !== 'ARRIVED') {
        return res.status(400).json({ message: 'You must mark arrival before uploading the Before Photo.' });
      }
      if (!req.file) {
        return res.status(400).json({ message: 'Please select or capture a Before Photo image.' });
      }

      booking.beforePhotoUrl = `/uploads/${req.file.filename}`;
      booking.beforePhotoMeta = {
        lat: req.user.location.coordinates[1],
        lng: req.user.location.coordinates[0],
        capturedAt: new Date(),
      };
      booking.status = 'IN_PROGRESS';
      booking.timeline.push({ label: 'Before Photo uploaded — repair started' });
      await booking.save();

      const io = req.app.get('io');
      await emitBookingUpdate(io, booking._id);

      const formatted = await formatBookingForViewer(booking._id, req.user);
      return res.json({ booking: formatted });
    } catch (err) {
      console.error('[Before Photo Error]', err);
      return res.status(500).json({ message: err.message || 'Before Photo upload failed' });
    }
  }
);

// POST /api/bookings/:id/addon — Worker requests approved spare part from capped rate card
router.post('/:id/addon', authenticate, requireRole('technician'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id).populate('serviceId');
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.technicianId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not assigned to this booking.' });
    }
    if (booking.status !== 'IN_PROGRESS') {
      return res.status(400).json({ message: 'Spare parts can only be requested while repair is In Progress.' });
    }

    const { addOnName } = req.body;
    const allowedItem = booking.serviceId.allowedAddOns.find((a) => a.name === addOnName);
    if (!allowedItem) {
      return res.status(400).json({
        message: 'Only spare parts from the fixed Admin-capped rate card are allowed.',
      });
    }

    booking.pendingAddOn = { name: allowedItem.name, price: allowedItem.price };
    booking.status = 'ADDON_PENDING';
    booking.timeline.push({
      label: `Spare part requested: ${allowedItem.name} (₹${allowedItem.price})`,
    });
    await booking.save();

    const io = req.app.get('io');
    await emitBookingUpdate(io, booking._id);
    if (io) {
      io.to(`user_${booking.homeownerId.toString()}`).emit('addon_requested', {
        bookingId: booking._id.toString(),
        pendingAddOn: booking.pendingAddOn,
      });
    }

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[AddOn Request Error]', err);
    return res.status(500).json({ message: 'Could not request spare part' });
  }
});

// PATCH /api/bookings/:id/addon-respond — Customer approves or rejects spare part
router.patch('/:id/addon-respond', authenticate, requireRole('homeowner'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.homeownerId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not your booking.' });
    }
    if (booking.status !== 'ADDON_PENDING' || !booking.pendingAddOn) {
      return res.status(400).json({ message: 'No pending spare part request to respond to.' });
    }

    const approve = Boolean(req.body.approve);
    const part = booking.pendingAddOn;

    if (approve) {
      booking.approvedAddOns.push({ name: part.name, price: part.price });
      booking.totalAmount += part.price;
      booking.timeline.push({
        label: `Customer approved spare part: ${part.name} (+₹${part.price} added to escrow)`,
      });
    } else {
      booking.timeline.push({
        label: `Customer declined spare part: ${part.name}`,
      });
    }

    booking.pendingAddOn = null;
    booking.status = 'IN_PROGRESS';
    await booking.save();

    const io = req.app.get('io');
    await emitBookingUpdate(io, booking._id);

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[AddOn Respond Error]', err);
    return res.status(500).json({ message: 'Failed to respond to spare part request' });
  }
});

// POST /api/bookings/:id/complete — Dual-Proof Close (After Photo + 4-Digit Secret Code)
router.post(
  '/:id/complete',
  authenticate,
  requireRole('technician'),
  upload.single('photo'),
  async (req, res) => {
    try {
      const booking = await Booking.findById(req.params.id).select('+otpHash');
      if (!booking) return res.status(404).json({ message: 'Booking not found' });
      if (String(booking.technicianId) !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Not assigned to this booking.' });
      }
      if (booking.status !== 'IN_PROGRESS') {
        return res.status(400).json({
          message: `Cannot complete job from status ${booking.status}. Ensure Before Photo is uploaded and no spare-part approval is pending.`,
        });
      }
      if (!booking.beforePhotoUrl) {
        return res.status(400).json({ message: 'Before Photo is mandatory before completion.' });
      }
      if (!req.file) {
        return res.status(400).json({ message: 'Please upload the After Photo proof.' });
      }

      const otp = String(req.body.otp || '').trim();
      if (!/^\d{4}$/.test(otp)) {
        return res.status(400).json({ message: 'Enter the valid 4-digit Secret Code from the customer.' });
      }
      if (booking.otpAttempts >= 3) {
        return res.status(429).json({
          message: 'Maximum OTP attempts (3) reached. Use "Customer Refusing Secret Code — Report Problem" to escalate to Manager.',
        });
      }

      const isMatch = await bcrypt.compare(otp, booking.otpHash);
      if (!isMatch) {
        booking.otpAttempts += 1;
        await booking.save();
        return res.status(400).json({
          message: `Incorrect 4-digit Secret Code (${3 - booking.otpAttempts} attempts remaining).`,
        });
      }

      booking.afterPhotoUrl = `/uploads/${req.file.filename}`;
      booking.afterPhotoMeta = {
        lat: req.user.location.coordinates[1],
        lng: req.user.location.coordinates[0],
        capturedAt: new Date(),
      };
      booking.status = 'COMPLETED';
      booking.paymentStatus = 'RELEASED_TO_TECH';
      booking.timeline.push({
        label: `Completed with After Photo & 4-digit Secret Code. ₹${booking.totalAmount} released to worker.`,
      });
      await booking.save();

      await User.findByIdAndUpdate(req.user._id, { $inc: { completedJobsCount: 1 } });

      const io = req.app.get('io');
      await emitBookingUpdate(io, booking._id);

      const formatted = await formatBookingForViewer(booking._id, req.user);
      return res.json({ booking: formatted });
    } catch (err) {
      console.error('[Complete Booking Error]', err);
      return res.status(500).json({ message: 'Failed to complete booking' });
    }
  }
);

// POST /api/bookings/:id/dispute-otp — OTP Hostage Override (Protects honest workers)
router.post(
  '/:id/dispute-otp',
  authenticate,
  requireRole('technician'),
  upload.single('photo'),
  async (req, res) => {
    try {
      const booking = await Booking.findById(req.params.id);
      if (!booking) return res.status(404).json({ message: 'Booking not found' });
      if (String(booking.technicianId) !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Not assigned to this booking.' });
      }
      if (!['IN_PROGRESS', 'ADDON_PENDING'].includes(booking.status)) {
        return res.status(400).json({ message: 'OTP dispute can only be triggered during active repair.' });
      }
      if (!req.file) {
        return res.status(400).json({ message: 'Please upload the After Photo proof before reporting an OTP refusal.' });
      }

      booking.afterPhotoUrl = `/uploads/${req.file.filename}`;
      booking.afterPhotoMeta = {
        lat: req.user.location.coordinates[1],
        lng: req.user.location.coordinates[0],
        capturedAt: new Date(),
      };
      booking.pendingAddOn = null;
      booking.status = 'OTP_DISPUTE_HOLD';
      booking.paymentStatus = 'DISPUTE_FROZEN';
      booking.scopeRefusalFlag = true;
      booking.disputeReason =
        (req.body.reason || '').trim() ||
        'Customer demanded unbooked free extra work and withheld the 4-digit Secret Code.';
      booking.timeline.push({
        label: 'Worker uploaded After Photo & reported Secret Code refusal — escalated to Manager',
      });
      await booking.save();

      const io = req.app.get('io');
      await emitBookingUpdate(io, booking._id);
      if (io) {
        io.to('role_admin').emit('dispute_raised', { bookingId: booking._id.toString() });
      }

      const formatted = await formatBookingForViewer(booking._id, req.user);
      return res.json({ booking: formatted });
    } catch (err) {
      console.error('[Dispute OTP Error]', err);
      return res.status(500).json({ message: 'Failed to submit OTP dispute' });
    }
  }
);

// POST /api/bookings/:id/rate — Customer Rating with Revenge-Rating Quarantine Shield
router.post('/:id/rate', authenticate, requireRole('homeowner'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.homeownerId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not your booking.' });
    }
    if (!['COMPLETED', 'OTP_DISPUTE_HOLD'].includes(booking.status)) {
      return res.status(400).json({ message: 'You can only rate finished or disputed jobs.' });
    }
    if (booking.rating !== null) {
      return res.status(400).json({ message: 'You have already submitted a rating for this repair.' });
    }

    const numRating = Number(req.body.rating);
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5 stars.' });
    }

    const isRevengeRating = booking.scopeRefusalFlag && numRating < 3;
    booking.rating = numRating;
    booking.ratingComment = (req.body.comment || '').trim();
    booking.ratingQuarantined = isRevengeRating;
    booking.timeline.push({
      label: isRevengeRating
        ? `Customer left ${numRating}★ rating during scope dispute — auto-quarantined to protect worker`
        : `Customer rated repair ${numRating}★`,
    });
    await booking.save();

    if (!isRevengeRating && booking.technicianId) {
      const tech = await User.findById(booking.technicianId);
      if (tech) {
        const count = tech.ratingCount || 1;
        const nextAvg = ((tech.ratingAverage * count) + numRating) / (count + 1);
        tech.ratingAverage = Number(nextAvg.toFixed(2));
        tech.ratingCount = count + 1;
        await tech.save();
      }
    }

    const io = req.app.get('io');
    await emitBookingUpdate(io, booking._id);

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted, quarantined: isRevengeRating });
  } catch (err) {
    console.error('[Rate Error]', err);
    return res.status(500).json({ message: 'Failed to submit rating' });
  }
});

// POST /api/bookings/:id/messages — Permanent Real-Time Job Chat
router.post('/:id/messages', authenticate, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    const uid = req.user._id.toString();
    const isOwner = String(booking.homeownerId) === uid;
    const isTech = booking.technicianId && String(booking.technicianId) === uid;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isTech && !isAdmin) {
      return res.status(403).json({ message: 'Not authorized to message on this booking.' });
    }

    const text = String(req.body.text || '').trim();
    if (!text) {
      return res.status(400).json({ message: 'Message cannot be empty.' });
    }

    const msg = {
      senderId: req.user._id,
      senderName: req.user.name,
      senderRole: req.user.role,
      text,
      createdAt: new Date(),
    };
    booking.messages.push(msg);
    await booking.save();

    const io = req.app.get('io');
    await emitBookingUpdate(io, booking._id);

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.status(201).json({ booking: formatted });
  } catch (err) {
    console.error('[Message Error]', err);
    return res.status(500).json({ message: 'Failed to send message' });
  }
});

module.exports = router;
