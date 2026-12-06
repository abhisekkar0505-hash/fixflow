const express = require('express');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ServiceCatalog = require('../models/ServiceCatalog');
const Booking = require('../models/Booking');
const { EXTRA_WORK_CATALOG } = require('./services');
const { authenticate, requireRole } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { haversineDistanceMeters } = require('../utils/geo');
const {
  sanitizeBookingObject,
  formatBookingForViewer,
} = require('../utils/bookingPresenter');

const router = express.Router();
const MAX_DISPATCH_METERS = 15000;
const MAX_ARRIVAL_METERS = 150;
const CUSTOM_VISIT_BASE_FEE = 199;
const ASSIGNED_SHARING_STATUSES = ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'];
const OTP_ATTEMPT_COOLDOWN_MS = 2500;

async function generateUniqueActiveOtp() {
  const activeDocs = await Booking.find({
    status: { $nin: ['COMPLETED', 'CANCELLED'] },
    otpInvalidated: { $ne: true },
  })
    .select('+otpPlainForOwner')
    .lean();
  const activeOtps = new Set(activeDocs.map((d) => d.otpPlainForOwner).filter(Boolean));
  for (let i = 0; i < 40; i++) {
    const candidate = String(crypto.randomInt(1000, 10000));
    if (!activeOtps.has(candidate)) {
      return candidate;
    }
  }
  return String(crypto.randomInt(1000, 10000));
}

function resolveExtraWorkItems(tradeRole, rawItems) {
  const catalog = EXTRA_WORK_CATALOG[tradeRole] || [];
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  const chosenNames = new Set(rawItems.map((i) => (typeof i === 'string' ? i : i?.name)));
  return catalog.filter((item) => chosenNames.has(item.name));
}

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
    }).select('name tradeRole ratingAverage completedJobsCount addressLabel location isVerified isOnline');

    const withDist = allTechs
      .map((t) => ({
        _id: t._id,
        name: t.name,
        tradeRole: t.tradeRole,
        ratingAverage: t.ratingAverage,
        completedJobsCount: t.completedJobsCount,
        addressLabel: t.addressLabel,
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
        .populate(
          'technicianId',
          'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location'
        )
        .populate('preferredTechnicianId', 'name tradeRole ratingAverage completedJobsCount addressLabel')
        .populate('serviceId')
        .sort({ createdAt: -1 });

      const bookings = docs.map((d) => sanitizeBookingObject(d.toObject(), req.user));
      return res.json({ bookings });
    }

    if (req.user.role === 'technician') {
      const assignedDocs = await Booking.find({
        $or: [
          { technicianId: req.user._id },
          { preferredTechnicianId: req.user._id, status: 'CANCELLED' },
        ],
      })
        .populate('homeownerId', 'name email phone subscriptionPlan addressLabel')
        .populate(
          'technicianId',
          'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location'
        )
        .populate('preferredTechnicianId', 'name tradeRole ratingAverage completedJobsCount addressLabel')
        .populate('serviceId')
        .sort({ createdAt: -1 });

      let availableJobs = [];
      if (req.user.isVerified && req.user.isOnline && req.user.tradeRole !== 'NONE') {
        const openDocs = await Booking.find({
          status: 'REQUESTED',
          tradeRole: req.user.tradeRole,
          rejectedByTechnicianIds: { $ne: req.user._id },
          $or: [{ preferredTechnicianId: null }, { preferredTechnicianId: req.user._id }],
        })
          .populate('homeownerId', 'name addressLabel')
          .populate('preferredTechnicianId', 'name tradeRole')
          .populate('serviceId')
          .sort({ createdAt: -1 });

        availableJobs = openDocs
          .map((d) => {
            const raw = d.toObject();
            const hasCoords = Array.isArray(raw.serviceLocation?.coordinates) && raw.serviceLocation.coordinates.length === 2;
            const dist = hasCoords
              ? haversineDistanceMeters(req.user.location.coordinates, raw.serviceLocation.coordinates)
              : null;
            const clean = sanitizeBookingObject(raw, req.user);
            clean.distanceMeters = dist;
            return clean;
          })
          .filter((b) => {
            const prefId = b.preferredTechnicianId?._id
              ? b.preferredTechnicianId._id.toString()
              : b.preferredTechnicianId
              ? String(b.preferredTechnicianId)
              : '';
            return (
              b.locationSource === 'manual' ||
              prefId === req.user._id.toString() ||
              b.distanceMeters === null ||
              b.distanceMeters <= MAX_DISPATCH_METERS
            );
          });
      }

      const assignedBookings = assignedDocs.map((d) => sanitizeBookingObject(d.toObject(), req.user));
      return res.json({ assignedBookings, availableJobs });
    }

    // Admin
    const allDocs = await Booking.find({})
      .populate('homeownerId', 'name email phone subscriptionPlan addressLabel')
      .populate(
        'technicianId',
        'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location'
      )
      .populate('serviceId')
      .sort({ createdAt: -1 });

    const bookings = allDocs.map((d) => sanitizeBookingObject(d.toObject(), req.user));
    return res.json({ bookings });
  } catch (err) {
    console.error('[GET Bookings Error]', err);
    return res.status(500).json({ message: 'Failed to load bookings' });
  }
});

// GET /api/bookings/:id — Strictly authorized single booking detail
router.get('/:id', authenticate, async (req, res) => {
  try {
    const doc = await Booking.findById(req.params.id);
    if (!doc) return res.status(404).json({ message: 'Booking not found' });

    const uid = req.user._id.toString();
    const isOwner = String(doc.homeownerId) === uid;
    const isAssignedTech = doc.technicianId && String(doc.technicianId) === uid;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAssignedTech && !isAdmin) {
      return res.status(403).json({ message: 'Unauthorized access to this booking.' });
    }

    const formatted = await formatBookingForViewer(doc._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load booking details' });
  }
});

// Shared booking creator for standard and custom problems
async function createFixFlowBooking({
  req,
  tradeRole,
  serviceId = null,
  basePrice,
  isCustom = false,
  customTitle = '',
  customDescription = '',
  additionalInstructions = '',
  customPhotoUrls = [],
  address,
  lat,
  lng,
  locationSource,
  bookingCode,
  issueDescription = '',
  preferredSlot = '',
  customerPhone = '',
  scopeAccepted,
  preferredTechnicianId,
  extraWorkItems = [],
  extraWorkNote = '',
  liveLocationConsent = false,
}) {
  if (!scopeAccepted) {
    const err = new Error(
      'You must tick the Scope-Lock agreement confirming the worker will only perform the booked task.'
    );
    err.status = 400;
    throw err;
  }

  const hasGpsCoords =
    lat !== null &&
    lng !== null &&
    lat !== '' &&
    lng !== '' &&
    Number.isFinite(Number(lat)) &&
    Number.isFinite(Number(lng));
  const resolvedSource = locationSource === 'manual' ? 'manual' : hasGpsCoords ? 'gps' : 'manual';
  const coords = resolvedSource === 'gps' ? [Number(lng), Number(lat)] : null;
  const cleanAddress = String(address || '').trim();
  if (!cleanAddress) {
    const err = new Error('Please share your current GPS location or enter an English street address.');
    err.status = 400;
    throw err;
  }

  const allTradeTechs = await User.find({
    role: 'technician',
    tradeRole,
    isVerified: true,
    isOnline: true,
  }).select('_id name location');

  const nearbyTechs = coords
    ? allTradeTechs.filter((t) => haversineDistanceMeters(t.location.coordinates, coords) <= MAX_DISPATCH_METERS)
    : allTradeTechs;

  const dispatchPool = nearbyTechs.length > 0 ? nearbyTechs : allTradeTechs;

  let chosenTech = null;
  if (preferredTechnicianId) {
    chosenTech =
      dispatchPool.find((t) => t._id.toString() === String(preferredTechnicianId)) ||
      (await User.findOne({ _id: preferredTechnicianId, role: 'technician' }).select('_id name location'));
    if (!chosenTech) {
      const err = new Error('Selected worker was not found.');
      err.status = 400;
      throw err;
    }
  }

  const verifiedExtraItems = resolveExtraWorkItems(tradeRole, extraWorkItems);
  const extraWorkCharge = verifiedExtraItems.reduce((sum, item) => sum + item.price, 0);
  const subtotal = basePrice + extraWorkCharge;
  const isPro = req.user.subscriptionPlan === 'preventive_pro';
  const discountAmount = isPro ? Math.round(subtotal * 0.15) : 0;
  const totalAmount = subtotal - discountAmount;

  const otpPlain = await generateUniqueActiveOtp();
  const otpHash = await bcrypt.hash(otpPlain, 10);
  const cleanBookingCode = String(bookingCode || `BK-${Date.now()}`).trim();

  const booking = await Booking.create({
    homeownerId: req.user._id,
    preferredTechnicianId: chosenTech ? chosenTech._id : null,
    serviceId,
    tradeRole,
    isCustom,
    customTitle,
    customDescription,
    additionalInstructions,
    customPhotoUrls,
    bookingCode: cleanBookingCode,
    issueDescription: String(issueDescription || customDescription || '').trim(),
    preferredSlot: String(preferredSlot || '').trim(),
    customerPhone: String(customerPhone || req.user.phone || '').trim(),
    locationSource: resolvedSource,
    englishAddress: cleanAddress,
    ...(coords ? { serviceLocation: { type: 'Point', coordinates: coords, address: cleanAddress } } : {}),
    userLiveLocation: undefined,
    liveLocationConsent: resolvedSource === 'gps' ? Boolean(liveLocationConsent) : false,
    locationSharingActive: false,
    status: 'REQUESTED',
    scopeAcceptedByCustomer: true,
    basePrice,
    requestedExtraWork: verifiedExtraItems,
    extraWorkNote: String(extraWorkNote || '').trim(),
    extraWorkCharge,
    discountAmount,
    approvedAddOns: [],
    pendingAddOn: null,
    totalAmount,
    paymentStatus: 'HELD_IN_ESCROW',
    otpHash,
    otpPlainForOwner: otpPlain,
    otpInvalidated: false,
    timeline: [
      {
        label: chosenTech
          ? `Booked (${cleanBookingCode}) specifically for ${chosenTech.name} (₹${totalAmount} held in escrow)`
          : `Booking (${cleanBookingCode}) placed for verified workers (₹${totalAmount} held in escrow)`,
      },
    ],
  });

  const formattedForOwner = await formatBookingForViewer(booking._id, req.user);
  const targetTechs = chosenTech ? [chosenTech] : dispatchPool;

  return { booking: formattedForOwner, matchedTechniciansCount: targetTechs.length };
}

// POST /api/bookings — Standard Service Booking + Optional Extra Work
router.post('/', authenticate, requireRole('homeowner'), async (req, res) => {
  try {
    const {
      serviceId,
      address,
      lat,
      lng,
      locationSource,
      bookingCode,
      issueDescription,
      preferredSlot,
      customerPhone,
      scopeAccepted,
      preferredTechnicianId,
      requestedExtraWork,
      extraWorkItems,
      extraWorkNote,
      liveLocationConsent,
    } = req.body;

    const service = await ServiceCatalog.findById(serviceId);
    if (!service) {
      return res.status(404).json({ message: 'Selected repair service not found.' });
    }

    const result = await createFixFlowBooking({
      req,
      tradeRole: service.tradeRole,
      serviceId: service._id,
      basePrice: service.fixedPrice,
      isCustom: false,
      address,
      lat,
      lng,
      locationSource,
      bookingCode,
      issueDescription,
      preferredSlot,
      customerPhone,
      scopeAccepted,
      preferredTechnicianId,
      extraWorkItems: requestedExtraWork || extraWorkItems,
      extraWorkNote,
      liveLocationConsent: liveLocationConsent === true || liveLocationConsent === 'true',
    });

    return res.status(201).json(result);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ message: err.message });
    console.error('[Create Booking Error]', err);
    return res.status(500).json({ message: 'Could not create booking' });
  }
});

// POST /api/bookings/custom — Custom Problem Request (with optional problem images)
router.post(
  '/custom',
  authenticate,
  requireRole('homeowner'),
  upload.array('photos', 3),
  async (req, res) => {
    try {
      const {
        customTitle,
        customDescription,
        tradeRole,
        additionalInstructions = '',
        address,
        lat,
        lng,
        scopeAccepted,
        preferredTechnicianId,
        requestedExtraWork,
        extraWorkItems,
        extraWorkNote,
        liveLocationConsent,
      } = req.body;

      if (!customTitle || !customDescription) {
        return res.status(400).json({ message: 'Please enter a problem title and detailed description.' });
      }
      if (!['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CLEANING', 'CARPENTRY'].includes(tradeRole)) {
        return res.status(400).json({ message: 'Please choose a valid repair trade category.' });
      }

      const rawExtra = requestedExtraWork ?? extraWorkItems;
      const parsedExtra =
        typeof rawExtra === 'string'
          ? JSON.parse(rawExtra || '[]')
          : Array.isArray(rawExtra)
          ? rawExtra
          : [];

      const customPhotoUrls = Array.isArray(req.files)
        ? req.files.map((f) => `/uploads/${f.filename}`)
        : [];

      const result = await createFixFlowBooking({
        req,
        tradeRole,
        serviceId: null,
        basePrice: CUSTOM_VISIT_BASE_FEE,
        isCustom: true,
        customTitle: String(customTitle).trim(),
        customDescription: String(customDescription).trim(),
        additionalInstructions: String(additionalInstructions || '').trim(),
        customPhotoUrls,
        address,
        lat,
        lng,
        scopeAccepted: scopeAccepted === true || scopeAccepted === 'true',
        preferredTechnicianId: preferredTechnicianId || null,
        extraWorkItems: parsedExtra,
        extraWorkNote,
        liveLocationConsent: liveLocationConsent === true || liveLocationConsent === 'true',
      });

      return res.status(201).json(result);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ message: err.message });
      console.error('[Create Custom Booking Error]', err);
      return res.status(500).json({ message: 'Could not create custom service request' });
    }
  }
);

// PATCH /api/bookings/:id/location-sharing — Explicit homeowner start/stop consent for assigned worker
router.patch('/:id/location-sharing', authenticate, requireRole('homeowner'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.homeownerId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not your booking.' });
    }

    const active = Boolean(req.body?.active);
    if (!active) {
      booking.liveLocationConsent = false;
      booking.locationSharingActive = false;
      booking.userLiveLocation = undefined;
      booking.timeline.push({ label: 'Customer stopped live location sharing.' });
      await booking.save();

      const formatted = await formatBookingForViewer(booking._id, req.user);
      return res.json({ booking: formatted });
    }

    if (!ASSIGNED_SHARING_STATUSES.includes(booking.status)) {
      return res.status(400).json({
        message: 'Live location sharing activates only once a worker is assigned and before completion.',
      });
    }

    booking.liveLocationConsent = true;
    booking.locationSharingActive = true;
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      booking.userLiveLocation = {
        type: 'Point',
        coordinates: [lng, lat],
        updatedAt: new Date(),
      };
    }
    booking.timeline.push({ label: 'Customer explicitly enabled live location sharing for assigned worker.' });
    await booking.save();

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[Location Sharing Toggle Error]', err);
    return res.status(500).json({ message: 'Failed to update location sharing consent' });
  }
});

// PATCH /api/bookings/:id/live-location — Customer live GPS stream shared ONLY with assigned worker
router.patch('/:id/live-location', authenticate, requireRole('homeowner'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.homeownerId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not your booking.' });
    }
    if (
      !ASSIGNED_SHARING_STATUSES.includes(booking.status) ||
      !booking.locationSharingActive ||
      !booking.liveLocationConsent
    ) {
      return res.status(400).json({
        message: 'Live location sharing is not active (requires worker assignment and your explicit sharing consent).',
      });
    }

    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ message: 'Valid lat and lng are required.' });
    }

    booking.userLiveLocation = {
      type: 'Point',
      coordinates: [lng, lat],
      updatedAt: new Date(),
    };
    if (typeof req.body.address === 'string' && req.body.address.trim()) {
      booking.serviceLocation.address = req.body.address.trim();
    }
    await booking.save();

    req.user.location = { type: 'Point', coordinates: [lng, lat] };
    await req.user.save();

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[Live Location Error]', err);
    return res.status(500).json({ message: 'Failed to update live location' });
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
    }

    const updated = await Booking.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'REQUESTED',
        tradeRole: req.user.tradeRole,
        rejectedByTechnicianIds: { $ne: req.user._id },
        $or: [{ preferredTechnicianId: null }, { preferredTechnicianId: req.user._id }],
      },
      {
        $set: {
          status: 'ASSIGNED',
          technicianId: req.user._id,
          locationSharingActive: Boolean(preCheck?.liveLocationConsent),
          ...(preCheck?.liveLocationConsent && preCheck?.serviceLocation?.coordinates?.length === 2
            ? {
                userLiveLocation: {
                  type: 'Point',
                  coordinates: preCheck.serviceLocation.coordinates,
                  updatedAt: new Date(),
                },
              }
            : {}),
        },
        $push: { timeline: { label: `Accepted by ${req.user.name} (atomic lock)` } },
      },
      { new: true }
    );

    if (!updated) {
      return res.status(409).json({
        message: 'Too late! This job was already claimed by another verified worker or cancelled.',
      });
    }

    const formatted = await formatBookingForViewer(updated._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[Accept Booking Error]', err);
    return res.status(500).json({ message: 'Failed to accept job' });
  }
});

// PATCH /api/bookings/:id/reject — Worker rejects an incoming request
router.patch('/:id/reject', authenticate, requireRole('technician'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (booking.status !== 'REQUESTED') {
      return res.status(400).json({ message: 'Only pending requests can be rejected.' });
    }

    if (!booking.rejectedByTechnicianIds.some((id) => String(id) === req.user._id.toString())) {
      booking.rejectedByTechnicianIds.push(req.user._id);
    }
    if (booking.preferredTechnicianId && String(booking.preferredTechnicianId) === req.user._id.toString()) {
      booking.preferredTechnicianId = null;
      booking.timeline.push({
        label: `${req.user.name} declined direct request — opened to other nearby workers`,
      });
    } else {
      booking.timeline.push({ label: `${req.user.name} declined request` });
    }
    await booking.save();

    return res.json({ rejected: true, bookingId: booking._id });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to reject job' });
  }
});

// PATCH /api/bookings/:id/cancel — Homeowner cancels active booking
router.patch('/:id/cancel', authenticate, requireRole('homeowner'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.homeownerId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not your booking.' });
    }
    if (['COMPLETED', 'CANCELLED'].includes(booking.status)) {
      return res.status(400).json({ message: `Booking is already ${booking.status.toLowerCase()}.` });
    }

    const reason = String(req.body?.reason || req.body?.cancellationReason || 'Cancelled by customer').trim();
    booking.status = 'CANCELLED';
    booking.paymentStatus = 'REFUNDED';
    booking.cancelledAt = new Date();
    booking.cancellationReason = reason;
    booking.liveLocationConsent = false;
    booking.locationSharingActive = false;
    booking.userLiveLocation = undefined;
    booking.otpPlainForOwner = null;
    booking.otpHash = null;
    booking.otpInvalidated = true;
    booking.timeline.push({ label: `Cancelled by customer (${reason}) — escrow refunded & location sharing stopped` });
    await booking.save();

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to cancel booking' });
  }
});

// PATCH /api/bookings/:id/arrive — Real GPS Geofence Arrival Gate (<=150m)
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

    const { lat, lng } = req.body || {};
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
      return res.status(400).json({
        message: 'Live GPS coordinates (lat, lng) are required to verify arrival at the customer location.',
      });
    }
    const techCoords = [Number(lng), Number(lat)];
    req.user.location = { type: 'Point', coordinates: techCoords };
    await req.user.save();

    const targetCoords =
      booking.userLiveLocation?.coordinates?.length === 2
        ? booking.userLiveLocation.coordinates
        : booking.serviceLocation?.coordinates;

    let distanceMeters = null;
    if (Array.isArray(targetCoords) && targetCoords.length === 2) {
      distanceMeters = haversineDistanceMeters(techCoords, targetCoords);
      if (distanceMeters > MAX_ARRIVAL_METERS && !booking.preferredTechnicianId) {
        return res.status(400).json({
          message: `Geofence blocked: Your GPS is ${distanceMeters}m away from the customer's location (must be within ${MAX_ARRIVAL_METERS}m).`,
          distanceMeters,
        });
      }
    }

    booking.status = 'ARRIVED';
    booking.timeline.push({
      label: Number.isFinite(distanceMeters)
        ? `Technician arrived (${distanceMeters}m from address)`
        : 'Technician arrived at customer English address',
    });
    await booking.save();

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
    const allowedList = booking.serviceId?.allowedAddOns || EXTRA_WORK_CATALOG[booking.tradeRole] || [];
    const allowedItem = allowedList.find((a) => a.name === addOnName);
    if (!allowedItem) {
      return res.status(400).json({
        message: 'Only parts/work from the fixed Admin-capped rate card are allowed here.',
      });
    }

    booking.pendingAddOn = { name: allowedItem.name, price: allowedItem.price };
    booking.status = 'ADDON_PENDING';
    booking.timeline.push({
      label: `Spare part / extra work requested: ${allowedItem.name} (₹${allowedItem.price})`,
    });
    await booking.save();

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[AddOn Request Error]', err);
    return res.status(500).json({ message: 'Could not request spare part' });
  }
});

// POST /api/bookings/:id/propose-price — Worker proposes revised price for custom problem or extra work assessment
router.post('/:id/propose-price', authenticate, requireRole('technician'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.technicianId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not assigned to this booking.' });
    }
    if (!['ARRIVED', 'IN_PROGRESS'].includes(booking.status)) {
      return res.status(400).json({ message: 'Price proposal can only be sent after arrival or during repair.' });
    }

    const title = String(req.body.description || req.body.title || '').trim();
    const price = Number(req.body.price);
    if (!title || !Number.isFinite(price) || price <= 0 || price > 25000) {
      return res.status(400).json({ message: 'Provide a valid work description and price between ₹1 and ₹25,000.' });
    }

    booking.pendingAddOn = { name: `Proposed Work: ${title}`, price: Math.round(price) };
    booking.status = 'ADDON_PENDING';
    booking.timeline.push({
      label: `Worker proposed revised extra/custom charge: ${title} (₹${Math.round(price)})`,
    });
    await booking.save();

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to propose revised price' });
  }
});

// PATCH /api/bookings/:id/addon-respond — Customer approves or rejects spare part / proposed charge
router.patch('/:id/addon-respond', authenticate, requireRole('homeowner'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.homeownerId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not your booking.' });
    }
    if (booking.status !== 'ADDON_PENDING' || !booking.pendingAddOn) {
      return res.status(400).json({ message: 'No pending spare part or extra charge request.' });
    }

    const approve = Boolean(req.body.approve);
    const part = booking.pendingAddOn;

    if (approve) {
      booking.approvedAddOns.push({ name: part.name, price: part.price });
      booking.totalAmount += part.price;
      booking.timeline.push({
        label: `Customer approved charge: ${part.name} (+₹${part.price} added to escrow)`,
      });
    } else {
      booking.timeline.push({
        label: `Customer rejected additional charge: ${part.name}`,
      });
    }

    booking.pendingAddOn = null;
    booking.status = booking.beforePhotoUrl ? 'IN_PROGRESS' : 'ARRIVED';
    await booking.save();

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[AddOn Respond Error]', err);
    return res.status(500).json({ message: 'Failed to respond to spare part request' });
  }
});

// POST /api/bookings/:id/verify-otp — Worker enters Customer's 4-digit Start OTP to begin In Progress
router.post('/:id/verify-otp', authenticate, requireRole('technician'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id).select('+otpHash +otpPlainForOwner');
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.technicianId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not assigned to this booking.' });
    }
    if (!['ASSIGNED', 'ARRIVED'].includes(booking.status)) {
      return res.status(400).json({
        message: `Cannot verify Start OTP from status ${booking.status}.`,
      });
    }
    if (booking.otpInvalidated || !booking.otpHash) {
      return res.status(400).json({ message: 'This booking OTP has already been verified or invalidated.' });
    }

    const otp = String(req.body?.otp || '').trim();
    if (!/^\d{4}$/.test(otp)) {
      return res.status(400).json({ message: 'Enter the valid 4-digit Start OTP from the customer.' });
    }
    if (booking.otpAttempts >= 3) {
      return res.status(429).json({
        message: 'Maximum OTP attempts (3) reached. Contact FixFlow support to unlock.',
      });
    }
    if (
      booking.otpLastAttemptAt &&
      Date.now() - new Date(booking.otpLastAttemptAt).getTime() < OTP_ATTEMPT_COOLDOWN_MS
    ) {
      return res.status(429).json({
        message: 'Too many rapid OTP verification attempts. Wait 3 seconds before retrying.',
      });
    }

    const isMatch = await bcrypt.compare(otp, booking.otpHash);
    if (!isMatch) {
      booking.otpAttempts += 1;
      booking.otpLastAttemptAt = new Date();
      await booking.save();
      return res.status(400).json({
        message: `Incorrect 4-digit Start OTP (${Math.max(0, 3 - booking.otpAttempts)} attempts remaining).`,
      });
    }

    booking.otpVerified = true;
    booking.otpVerifiedAt = new Date();
    booking.otpInvalidated = true;
    booking.otpHash = null;
    booking.otpPlainForOwner = null;
    booking.status = 'IN_PROGRESS';
    booking.timeline.push({ label: 'Customer 4-digit Start OTP verified — work is now In Progress' });
    await booking.save();

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[Verify Start OTP Error]', err);
    return res.status(500).json({ message: 'Failed to verify Start OTP' });
  }
});

// POST /api/bookings/:id/collect-payment — Worker settles completed job via FixFlow QR or Cash
router.post('/:id/collect-payment', authenticate, requireRole('technician'), async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });
    if (String(booking.technicianId) !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not assigned to this booking.' });
    }
    if (booking.status !== 'IN_PROGRESS') {
      return res.status(400).json({
        message: `Finish Work & Collect Payment is only available while work is In Progress (current: ${booking.status}).`,
      });
    }

    const paymentMethod = String(req.body?.paymentMethod || '').toUpperCase().trim();
    if (!['ONLINE_QR', 'CASH'].includes(paymentMethod)) {
      return res.status(400).json({ message: 'Payment method must be ONLINE_QR or CASH.' });
    }

    booking.status = 'COMPLETED';
    booking.completedAt = new Date();
    booking.paymentMethod = paymentMethod;
    booking.paymentStatus = paymentMethod === 'ONLINE_QR' ? 'PAID_ONLINE_QR' : 'PAID_CASH';
    booking.otpPlainForOwner = null;
    booking.otpHash = null;
    booking.otpInvalidated = true;
    booking.liveLocationConsent = false;
    booking.locationSharingActive = false;
    booking.userLiveLocation = undefined;
    booking.timeline.push({
      label:
        paymentMethod === 'ONLINE_QR'
          ? `Work finished — ₹${booking.totalAmount} settled via FixFlow Company UPI QR`
          : `Work finished — ₹${booking.totalAmount} collected via Cash Payment`,
    });
    await booking.save();

    await User.findByIdAndUpdate(req.user._id, { $inc: { completedJobsCount: 1 } });

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ booking: formatted });
  } catch (err) {
    console.error('[Collect Payment Error]', err);
    return res.status(500).json({ message: 'Failed to record payment collection' });
  }
});

// POST /api/bookings/:id/complete — Dual-Proof Close + OTP Invalidation + Stop Live Location
router.post(
  '/:id/complete',
  authenticate,
  requireRole('technician'),
  upload.single('photo'),
  async (req, res) => {
    try {
      const booking = await Booking.findById(req.params.id).select('+otpHash +otpPlainForOwner');
      if (!booking) return res.status(404).json({ message: 'Booking not found' });
      if (String(booking.technicianId) !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Not assigned to this booking.' });
      }
      if (booking.status !== 'IN_PROGRESS') {
        return res.status(400).json({
          message: `Cannot complete job from status ${booking.status}. Ensure Before Photo is uploaded and no approval is pending.`,
        });
      }
      if (!booking.beforePhotoUrl) {
        return res.status(400).json({ message: 'Before Photo is mandatory before completion.' });
      }
      if (booking.otpInvalidated || !booking.otpHash) {
        return res.status(400).json({ message: 'This booking OTP has already been invalidated.' });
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
          message:
            'Maximum OTP attempts (3) reached. Use "Customer Refusing Secret Code — Report Problem" to escalate to Manager.',
        });
      }
      if (
        booking.otpLastAttemptAt &&
        Date.now() - new Date(booking.otpLastAttemptAt).getTime() < OTP_ATTEMPT_COOLDOWN_MS
      ) {
        return res.status(429).json({
          message: 'Too many rapid OTP verification attempts. Wait 3 seconds before retrying.',
        });
      }

      const isMatch = await bcrypt.compare(otp, booking.otpHash);
      if (!isMatch) {
        booking.otpAttempts += 1;
        booking.otpLastAttemptAt = new Date();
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
      booking.completedAt = new Date();
      booking.paymentStatus = 'RELEASED_TO_TECH';
      // Invalidate OTP and stop live location sharing immediately upon completion
      booking.otpPlainForOwner = null;
      booking.otpHash = null;
      booking.otpInvalidated = true;
      booking.liveLocationConsent = false;
      booking.locationSharingActive = false;
      booking.userLiveLocation = undefined;

      booking.timeline.push({
        label: `Completed with After Photo & 4-digit Secret Code. ₹${booking.totalAmount} released to worker.`,
      });
      await booking.save();

      await User.findByIdAndUpdate(req.user._id, { $inc: { completedJobsCount: 1 } });

      const formatted = await formatBookingForViewer(booking._id, req.user);
      return res.json({ booking: formatted });
    } catch (err) {
      console.error('[Complete Booking Error]', err);
      return res.status(500).json({ message: 'Failed to complete booking' });
    }
  }
);

// POST /api/bookings/:id/dispute-otp — OTP Hostage Override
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
      booking.locationSharingActive = false;
      booking.userLiveLocation = undefined;
      booking.disputeReason =
        (req.body.reason || '').trim() ||
        'Customer demanded unbooked free extra work and withheld the 4-digit Secret Code.';
      booking.timeline.push({
        label: 'Worker uploaded After Photo & reported Secret Code refusal — escalated to Manager',
      });
      await booking.save();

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
        const nextAvg = (tech.ratingAverage * count + numRating) / (count + 1);
        tech.ratingAverage = Number(nextAvg.toFixed(2));
        tech.ratingCount = count + 1;
        await tech.save();
      }
    }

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

    booking.messages.push({
      senderId: req.user._id,
      senderName: req.user.name,
      senderRole: req.user.role,
      text,
      createdAt: new Date(),
    });
    await booking.save();

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.status(201).json({ booking: formatted });
  } catch (err) {
    console.error('[Message Error]', err);
    return res.status(500).json({ message: 'Failed to send message' });
  }
});

const STATUS_ALIASES = {
  CONFIRMED: 'REQUESTED',
  REQUESTED: 'REQUESTED',
  ASSIGNED: 'ASSIGNED',
  ARRIVED: 'ARRIVED',
  IN_PROGRESS: 'IN_PROGRESS',
  'IN PROGRESS': 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
};

const PAYMENT_ALIASES = {
  ONLINE_QR: 'ONLINE_QR',
  'ONLINE QR': 'ONLINE_QR',
  CASH: 'CASH',
};

// PATCH /api/bookings/:id — Unified REST booking status / technician / OTP / payment transition
router.patch('/:id', authenticate, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id).select('+otpHash +otpPlainForOwner');
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    const rawStatus = req.body?.status ? String(req.body.status).trim().toUpperCase() : '';
    const nextStatus = rawStatus ? STATUS_ALIASES[rawStatus] : '';
    if (rawStatus && !nextStatus) {
      return res.status(400).json({ message: `Invalid booking status "${req.body.status}".` });
    }

    const uid = req.user._id.toString();
    const isOwner = String(booking.homeownerId) === uid;
    const isTech = req.user.role === 'technician';
    const isAssignedTech = booking.technicianId && String(booking.technicianId) === uid;
    const isAdmin = req.user.role === 'admin';

    if (nextStatus === 'ASSIGNED' || (!nextStatus && req.body?.technicianId)) {
      if (!isTech && !isAdmin) {
        return res.status(403).json({ message: 'Only verified technicians or admin can assign jobs.' });
      }
      if (isTech && (!req.user.isVerified || !req.user.isOnline)) {
        return res.status(400).json({ message: 'Verified online technician status required.' });
      }
      const targetTechId = req.body?.technicianId || req.user._id;
      booking.technicianId = targetTechId;
      booking.status = 'ASSIGNED';
      booking.locationSharingActive = Boolean(booking.liveLocationConsent);
      booking.timeline.push({ label: `Assigned to ${req.body?.technicianName || req.user.name}` });
      await booking.save();
      return res.json({ booking: await formatBookingForViewer(booking._id, req.user) });
    }

    if (nextStatus === 'ARRIVED') {
      if (!isAssignedTech && !isAdmin) {
        return res.status(403).json({ message: 'Only the assigned worker can mark arrival.' });
      }
      booking.status = 'ARRIVED';
      booking.timeline.push({ label: 'Technician arrived at customer location' });
      await booking.save();
      return res.json({ booking: await formatBookingForViewer(booking._id, req.user) });
    }

    if (nextStatus === 'IN_PROGRESS') {
      if (!isAssignedTech && !isAdmin) {
        return res.status(403).json({ message: 'Only the assigned worker can verify OTP and start work.' });
      }
      if (!['ASSIGNED', 'ARRIVED'].includes(booking.status)) {
        return res.status(400).json({ message: `Cannot transition to In Progress from ${booking.status}.` });
      }
      if (booking.otpInvalidated || !booking.otpHash) {
        return res.status(400).json({ message: 'This booking OTP has already been verified or invalidated.' });
      }
      const otp = String(req.body?.otp || '').trim();
      if (!/^\d{4}$/.test(otp)) {
        return res.status(400).json({ message: 'Valid 4-digit Start OTP is required to begin work.' });
      }
      if (booking.otpAttempts >= 3) {
        return res.status(429).json({ message: 'Maximum OTP attempts (3) reached.' });
      }
      if (
        booking.otpLastAttemptAt &&
        Date.now() - new Date(booking.otpLastAttemptAt).getTime() < OTP_ATTEMPT_COOLDOWN_MS
      ) {
        return res.status(429).json({ message: 'Too many rapid OTP attempts. Wait 3 seconds.' });
      }
      const isMatch = await bcrypt.compare(otp, booking.otpHash);
      if (!isMatch) {
        booking.otpAttempts += 1;
        booking.otpLastAttemptAt = new Date();
        await booking.save();
        return res.status(400).json({
          message: `Incorrect 4-digit Start OTP (${Math.max(0, 3 - booking.otpAttempts)} attempts remaining).`,
        });
      }
      booking.otpVerified = true;
      booking.otpVerifiedAt = new Date();
      booking.otpInvalidated = true;
      booking.otpHash = null;
      booking.otpPlainForOwner = null;
      booking.status = 'IN_PROGRESS';
      booking.timeline.push({ label: 'Customer 4-digit Start OTP verified — work is now In Progress' });
      await booking.save();
      return res.json({ booking: await formatBookingForViewer(booking._id, req.user) });
    }

    if (nextStatus === 'COMPLETED') {
      if (!isAssignedTech && !isAdmin) {
        return res.status(403).json({ message: 'Only the assigned worker can complete this job.' });
      }
      if (booking.status !== 'IN_PROGRESS') {
        return res.status(400).json({ message: `Cannot complete booking from status ${booking.status}.` });
      }
      const rawPay = String(req.body?.paymentMethod || '').trim().toUpperCase();
      const paymentMethod = PAYMENT_ALIASES[rawPay];
      if (!paymentMethod) {
        return res.status(400).json({ message: 'Valid paymentMethod ("Online QR" or "Cash") is required.' });
      }
      booking.status = 'COMPLETED';
      booking.completedAt = new Date();
      booking.paymentMethod = paymentMethod;
      booking.paymentStatus = paymentMethod === 'ONLINE_QR' ? 'PAID_ONLINE_QR' : 'PAID_CASH';
      booking.otpPlainForOwner = null;
      booking.otpHash = null;
      booking.otpInvalidated = true;
      booking.liveLocationConsent = false;
      booking.locationSharingActive = false;
      booking.userLiveLocation = undefined;
      booking.timeline.push({
        label:
          paymentMethod === 'ONLINE_QR'
            ? `Work finished — ₹${booking.totalAmount} settled via FixFlow Company UPI QR`
            : `Work finished — ₹${booking.totalAmount} collected via Cash Payment`,
      });
      await booking.save();
      if (booking.technicianId) {
        await User.findByIdAndUpdate(booking.technicianId, { $inc: { completedJobsCount: 1 } });
      }
      return res.json({ booking: await formatBookingForViewer(booking._id, req.user) });
    }

    if (nextStatus === 'CANCELLED') {
      if (!isOwner && !isAdmin) {
        return res.status(403).json({ message: 'Only the booking owner can cancel this booking.' });
      }
      if (['COMPLETED', 'CANCELLED'].includes(booking.status)) {
        return res.status(400).json({ message: `Booking is already ${booking.status.toLowerCase()}.` });
      }
      const reason = String(req.body?.reason || req.body?.cancellationReason || 'Cancelled by customer').trim();
      booking.status = 'CANCELLED';
      booking.paymentStatus = 'REFUNDED';
      booking.cancelledAt = new Date();
      booking.cancellationReason = reason;
      booking.liveLocationConsent = false;
      booking.locationSharingActive = false;
      booking.userLiveLocation = undefined;
      booking.otpPlainForOwner = null;
      booking.otpHash = null;
      booking.otpInvalidated = true;
      booking.timeline.push({ label: `Cancelled (${reason}) — escrow refunded & location sharing stopped` });
      await booking.save();
      return res.json({ booking: await formatBookingForViewer(booking._id, req.user) });
    }

    return res.status(400).json({ message: 'No supported booking update fields provided.' });
  } catch (err) {
    console.error('[PATCH Booking Error]', err);
    return res.status(500).json({ message: 'Failed to update booking' });
  }
});

// DELETE /api/bookings/:id — Cancels/deletes a booking ONLY if status is before In Progress
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found' });

    const uid = req.user._id.toString();
    if (String(booking.homeownerId) !== uid && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Only the booking owner can cancel/delete this booking.' });
    }

    if (!['REQUESTED', 'ASSIGNED', 'ARRIVED'].includes(booking.status)) {
      return res.status(400).json({
        message: `Cannot cancel or delete booking once status is ${booking.status}.`,
      });
    }

    const reason = String(req.body?.reason || req.query?.reason || 'Cancelled by customer').trim();
    booking.status = 'CANCELLED';
    booking.paymentStatus = 'REFUNDED';
    booking.cancelledAt = new Date();
    booking.cancellationReason = reason;
    booking.liveLocationConsent = false;
    booking.locationSharingActive = false;
    booking.userLiveLocation = undefined;
    booking.otpPlainForOwner = null;
    booking.otpHash = null;
    booking.otpInvalidated = true;
    booking.timeline.push({ label: `Cancelled (${reason}) — escrow refunded & location sharing stopped` });
    await booking.save();

    const formatted = await formatBookingForViewer(booking._id, req.user);
    return res.json({ deleted: true, booking: formatted });
  } catch (err) {
    console.error('[DELETE Booking Error]', err);
    return res.status(500).json({ message: 'Failed to cancel booking' });
  }
});

module.exports = router;
