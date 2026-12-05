const express = require('express');
const User = require('../models/User');
const Booking = require('../models/Booking');
const { authenticate, signToken } = require('../middleware/auth');

const router = express.Router();

function sanitizeUser(userDoc) {
  const obj = userDoc.toObject ? userDoc.toObject() : { ...userDoc };
  delete obj.password;
  return obj;
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      phone,
      role = 'homeowner',
      tradeRole = 'NONE',
      addressLabel = 'Jaipur, Rajasthan',
      lat = 26.9124,
      lng = 75.7873,
      kycDocumentNote = '',
    } = req.body;

    if (!name || !email || !password || !phone) {
      return res.status(400).json({ message: 'Name, email, password, and phone are required.' });
    }

    if (!['homeowner', 'technician'].includes(role)) {
      return res.status(400).json({ message: 'Registration role must be homeowner or technician.' });
    }

    if (role === 'technician' && !['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CLEANING', 'CARPENTRY'].includes(tradeRole)) {
      return res.status(400).json({ message: 'Please select a valid specialist trade for technician registration.' });
    }

    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const parsedLng = Number.isFinite(Number(lng)) ? Number(lng) : 75.7873;
    const parsedLat = Number.isFinite(Number(lat)) ? Number(lat) : 26.9124;

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password,
      phone: phone.trim(),
      role,
      tradeRole: role === 'technician' ? tradeRole : 'NONE',
      // Homeowners are active immediately; Technicians MUST pass Admin KYC gate!
      isVerified: role === 'homeowner',
      isOnline: true,
      addressLabel: addressLabel.trim(),
      kycDocumentNote: kycDocumentNote.trim() || (role === 'technician' ? 'Self-submitted ID & Trade Certificate' : ''),
      location: {
        type: 'Point',
        coordinates: [parsedLng, parsedLat],
      },
    });

    const io = req.app.get('io');
    if (io && role === 'technician') {
      io.to('role_admin').emit('admin_kyc_update', {
        type: 'NEW_TECH_REGISTERED',
        technician: sanitizeUser(user),
      });
    }

    const token = signToken(user);
    return res.status(201).json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error('[Auth Register Error]', err);
    return res.status(500).json({ message: err.message || 'Registration failed' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');
    if (!user) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const valid = await user.comparePassword(password);
    if (!valid) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const token = signToken(user);
    return res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error('[Auth Login Error]', err);
    return res.status(500).json({ message: 'Login failed' });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  return res.json({ user: sanitizeUser(req.user) });
});

// PATCH /api/auth/subscription
router.patch('/subscription', authenticate, async (req, res) => {
  try {
    const { subscriptionPlan } = req.body;
    if (!['none', 'preventive_pro'].includes(subscriptionPlan)) {
      return res.status(400).json({ message: 'Invalid subscription plan.' });
    }
    req.user.subscriptionPlan = subscriptionPlan;
    await req.user.save();
    return res.json({ user: sanitizeUser(req.user) });
  } catch (err) {
    return res.status(500).json({ message: 'Could not update subscription plan' });
  }
});

// PATCH /api/auth/online-status
router.patch('/online-status', authenticate, async (req, res) => {
  try {
    if (req.user.role !== 'technician') {
      return res.status(403).json({ message: 'Only technicians can toggle online status.' });
    }
    const { isOnline } = req.body;
    req.user.isOnline = Boolean(isOnline);
    await req.user.save();

    const io = req.app.get('io');
    if (io) {
      io.to('role_admin').emit('technician_status_update', {
        technicianId: req.user._id.toString(),
        isOnline: req.user.isOnline,
      });
    }
    return res.json({ user: sanitizeUser(req.user) });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to update online status' });
  }
});

// PATCH /api/auth/location
router.patch('/location', authenticate, async (req, res) => {
  try {
    const { lat, lng, addressLabel } = req.body;
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      return res.status(400).json({ message: 'Valid lat and lng numbers are required.' });
    }

    req.user.location = {
      type: 'Point',
      coordinates: [parsedLng, parsedLat],
    };
    if (typeof addressLabel === 'string' && addressLabel.trim()) {
      req.user.addressLabel = addressLabel.trim();
    }
    await req.user.save();

    const io = req.app.get('io');
    if (io && req.user.role === 'technician') {
      const activeBookings = await Booking.find({
        technicianId: req.user._id,
        status: { $in: ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'] },
      }).select('_id homeownerId');

      for (const b of activeBookings) {
        io.to(`user_${b.homeownerId.toString()}`).emit('location_update', {
          bookingId: b._id.toString(),
          technicianId: req.user._id.toString(),
          coordinates: [parsedLng, parsedLat],
        });
      }
    }

    return res.json({ user: sanitizeUser(req.user) });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to update location' });
  }
});

module.exports = router;
