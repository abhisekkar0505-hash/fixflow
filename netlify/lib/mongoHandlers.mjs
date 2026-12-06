import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  User,
  ServiceCatalog,
  Booking,
  seedMongoDatabase,
  sanitizeMongoBooking,
  formatMongoBooking,
} from './mongoAdapter.mjs';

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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

function sanitizeUser(doc) {
  if (!doc) return null;
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  delete obj.password;
  return obj;
}

function signToken(user, secret) {
  return jwt.sign({ id: user._id.toString(), role: user.role, email: user.email }, secret, {
    expiresIn: '7d',
  });
}

async function getAuthUser(req, secret) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, secret);
    return await User.findById(decoded.id);
  } catch {
    return null;
  }
}

function resolveExtraWorkItems(extraWorkCatalog, tradeRole, rawItems) {
  const catalog = extraWorkCatalog[tradeRole] || [];
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  const chosenNames = new Set(rawItems.map((i) => (typeof i === 'string' ? i : i?.name)));
  return catalog.filter((item) => chosenNames.has(item.name));
}

export async function handleMongoRoute({
  req,
  url,
  pathname,
  method,
  jwtSecret,
  tradeRules,
  extraWorkCatalog,
  servicesTemplate,
  haversineDistanceMeters,
  saveUploadFile,
}) {
  if (method === 'GET' && pathname === '/api/health') {
    return json({
      ok: true,
      service: 'FixFlow API (Netlify + MongoDB Atlas)',
      storage: 'mongodb',
      timestamp: new Date().toISOString(),
    });
  }

  if (method === 'GET' && pathname === '/api/services') {
    const tradeRole = url.searchParams.get('tradeRole');
    const filter = tradeRole && tradeRole !== 'ALL' ? { tradeRole } : {};
    const [rawServices, rawWorkers] = await Promise.all([
      ServiceCatalog.find(filter).sort({ tradeRole: 1, fixedPrice: 1 }),
      User.find({ role: 'technician' })
        .select('name tradeRole ratingAverage completedJobsCount addressLabel isVerified isOnline')
        .sort({ isVerified: -1, ratingAverage: -1 }),
    ]);
    const seen = new Set();
    const services = rawServices.filter((s) => {
      const k = `${s.tradeRole}::${s.title}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const workers = rawWorkers.filter((w) => !tradeRole || tradeRole === 'ALL' || w.tradeRole === tradeRole);
    return json({ services, workers, tradeRules, extraWorkCatalog });
  }

  if (method === 'POST' && pathname === '/api/demo/quick-login') {
    const { email } = await req.json();
    if (!email) return json({ message: 'Demo account email is required.' }, 400);
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) return json({ message: `Account ${email} not found. Try Reset Demo.` }, 404);
    return json({ token: signToken(user, jwtSecret), user: sanitizeUser(user) });
  }

  if (method === 'POST' && pathname === '/api/demo/reset') {
    const result = await seedMongoDatabase(servicesTemplate);
    return json({ message: 'MongoDB demo data reset to clean Jaipur seed state.', ...result });
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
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
    } = await req.json();

    if (!name || !email || !password || !phone) {
      return json({ message: 'Name, email, password, and phone are required.' }, 400);
    }
    if (!['homeowner', 'technician'].includes(role)) {
      return json({ message: 'Registration role must be homeowner or technician.' }, 400);
    }
    if (
      role === 'technician' &&
      !['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CLEANING', 'CARPENTRY'].includes(tradeRole)
    ) {
      return json({ message: 'Please select a valid specialist trade for technician registration.' }, 400);
    }

    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) return json({ message: 'An account with this email already exists.' }, 409);

    const parsedLng = Number.isFinite(Number(lng)) ? Number(lng) : 75.7873;
    const parsedLat = Number.isFinite(Number(lat)) ? Number(lat) : 26.9124;

    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password,
      phone: phone.trim(),
      role,
      tradeRole: role === 'technician' ? tradeRole : 'NONE',
      isVerified: role === 'homeowner',
      isOnline: true,
      addressLabel: addressLabel.trim(),
      kycDocumentNote:
        kycDocumentNote.trim() || (role === 'technician' ? 'Self-submitted ID & Trade Certificate' : ''),
      location: { type: 'Point', coordinates: [parsedLng, parsedLat] },
    });

    return json({ token: signToken(user, jwtSecret), user: sanitizeUser(user) }, 201);
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const { email, password } = await req.json();
    if (!email || !password) return json({ message: 'Email and password are required.' }, 400);
    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');
    if (!user || !(await user.comparePassword(password))) {
      return json({ message: 'Invalid email or password.' }, 401);
    }
    return json({ token: signToken(user, jwtSecret), user: sanitizeUser(user) });
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    return json({ user: sanitizeUser(user) });
  }

  if (method === 'PATCH' && pathname === '/api/auth/subscription') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    const { subscriptionPlan } = await req.json();
    if (!['none', 'preventive_pro'].includes(subscriptionPlan)) {
      return json({ message: 'Invalid subscription plan.' }, 400);
    }
    user.subscriptionPlan = subscriptionPlan;
    await user.save();
    return json({ user: sanitizeUser(user) });
  }

  if (method === 'PATCH' && pathname === '/api/auth/online-status') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    if (user.role !== 'technician') {
      return json({ message: 'Only technicians can toggle online status.' }, 403);
    }
    const { isOnline } = await req.json();
    user.isOnline = Boolean(isOnline);
    await user.save();
    return json({ user: sanitizeUser(user) });
  }

  if (method === 'PATCH' && pathname === '/api/auth/location') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    const { lat, lng, addressLabel } = await req.json();
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
      return json({ message: 'Valid lat and lng numbers are required.' }, 400);
    }
    user.location = { type: 'Point', coordinates: [parsedLng, parsedLat] };
    if (typeof addressLabel === 'string' && addressLabel.trim()) {
      user.addressLabel = addressLabel.trim();
    }
    await user.save();
    return json({ user: sanitizeUser(user) });
  }

  if (method === 'GET' && pathname === '/api/bookings/check-nearby') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    const tradeRole = url.searchParams.get('tradeRole');
    const lat = Number(url.searchParams.get('lat'));
    const lng = Number(url.searchParams.get('lng'));
    if (!tradeRole || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      return json({ message: 'tradeRole, lat, and lng are required.' }, 400);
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
    return json({
      nearbyWorkers,
      withinRangeCount: nearbyWorkers.length,
      nearestDistanceMeters: withDist[0]?.distanceMeters ?? null,
      maxDistanceMeters: MAX_DISPATCH_METERS,
    });
  }

  if (method === 'GET' && pathname === '/api/bookings') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);

    if (user.role === 'homeowner') {
      const docs = await Booking.find({ homeownerId: user._id })
        .select('+otpPlainForOwner')
        .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
        .populate(
          'technicianId',
          'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location'
        )
        .populate('preferredTechnicianId', 'name tradeRole ratingAverage completedJobsCount addressLabel')
        .populate('serviceId')
        .sort({ createdAt: -1 });
      const bookings = docs.map((d) => sanitizeMongoBooking(d.toObject(), user));
      return json({ bookings });
    }

    if (user.role === 'technician') {
      const assignedDocs = await Booking.find({
        $or: [
          { technicianId: user._id },
          { preferredTechnicianId: user._id, status: 'CANCELLED' },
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
      if (user.isVerified && user.isOnline && user.tradeRole !== 'NONE') {
        const openDocs = await Booking.find({
          status: 'REQUESTED',
          tradeRole: user.tradeRole,
          rejectedByTechnicianIds: { $ne: user._id },
          $or: [{ preferredTechnicianId: null }, { preferredTechnicianId: user._id }],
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
              ? haversineDistanceMeters(user.location.coordinates, raw.serviceLocation.coordinates)
              : null;
            const clean = sanitizeMongoBooking(raw, user);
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
              prefId === user._id.toString() ||
              b.distanceMeters === null ||
              b.distanceMeters <= MAX_DISPATCH_METERS
            );
          });
      }

      const assignedBookings = assignedDocs.map((d) => sanitizeMongoBooking(d.toObject(), user));
      return json({ assignedBookings, availableJobs });
    }

    const allDocs = await Booking.find({})
      .populate('homeownerId', 'name email phone subscriptionPlan addressLabel')
      .populate(
        'technicianId',
        'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location'
      )
      .populate('serviceId')
      .sort({ createdAt: -1 });
    const bookings = allDocs.map((d) => sanitizeMongoBooking(d.toObject(), user));
    return json({ bookings });
  }

  // Strictly authorized single-booking fetch
  const singleBookingMatch = pathname.match(/^\/api\/bookings\/([^/]+)$/);
  if (method === 'GET' && singleBookingMatch) {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    const doc = await Booking.findById(singleBookingMatch[1]);
    if (!doc) return json({ message: 'Booking not found' }, 404);
    const uid = user._id.toString();
    const isOwner = String(doc.homeownerId) === uid;
    const isAssignedTech = doc.technicianId && String(doc.technicianId) === uid;
    if (!isOwner && !isAssignedTech && user.role !== 'admin') {
      return json({ message: 'Unauthorized access to this booking.' }, 403);
    }
    return json({ booking: await formatMongoBooking(doc._id, user) });
  }

  async function createBookingDoc({
    user,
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
      return {
        error: json(
          {
            message:
              'You must tick the Scope-Lock agreement confirming the worker will only perform the booked task.',
          },
          400
        ),
      };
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
      return {
        error: json(
          { message: 'Please share your current GPS location or enter an English street address.' },
          400
        ),
      };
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
        return {
          error: json(
            {
              message: 'Selected worker was not found.',
            },
            400
          ),
        };
      }
    }

    const verifiedExtraItems = resolveExtraWorkItems(extraWorkCatalog, tradeRole, extraWorkItems);
    const extraWorkCharge = verifiedExtraItems.reduce((sum, item) => sum + item.price, 0);
    const subtotal = basePrice + extraWorkCharge;
    const discountAmount = user.subscriptionPlan === 'preventive_pro' ? Math.round(subtotal * 0.15) : 0;
    const totalAmount = subtotal - discountAmount;
    const otpPlain = await generateUniqueActiveOtp();
    const otpHash = await bcrypt.hash(otpPlain, 10);
    const cleanBookingCode = String(bookingCode || `BK-${Date.now()}`).trim();

    const booking = await Booking.create({
      homeownerId: user._id,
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
      customerPhone: String(customerPhone || user.phone || '').trim(),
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

    const formatted = await formatMongoBooking(booking._id, user);
    return {
      response: json({ booking: formatted, matchedTechniciansCount: chosenTech ? 1 : dispatchPool.length }, 201),
    };
  }

  if (method === 'POST' && pathname === '/api/bookings') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    if (user.role !== 'homeowner') return json({ message: 'Only homeowners can create bookings.' }, 403);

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
    } = await req.json();

    const service = await ServiceCatalog.findById(serviceId);
    if (!service) return json({ message: 'Selected repair service not found.' }, 404);

    const out = await createBookingDoc({
      user,
      tradeRole: service.tradeRole,
      serviceId: service._id,
      basePrice: service.fixedPrice,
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
    return out.error || out.response;
  }

  if (method === 'POST' && pathname === '/api/bookings/custom') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    if (user.role !== 'homeowner') return json({ message: 'Only homeowners can create bookings.' }, 403);

    const contentType = req.headers.get('content-type') || '';
    let payload = {};
    const customPhotoUrls = [];

    if (contentType.includes('multipart/form-data')) {
      const fd = await req.formData();
      for (const key of ['customTitle', 'customDescription', 'tradeRole', 'additionalInstructions', 'address', 'lat', 'lng', 'scopeAccepted', 'preferredTechnicianId', 'requestedExtraWork', 'extraWorkItems', 'extraWorkNote', 'liveLocationConsent']) {
        if (fd.has(key)) payload[key] = fd.get(key);
      }
      const files = [...fd.getAll('photos'), ...fd.getAll('photo')].filter(
        (f) => f && typeof f.arrayBuffer === 'function' && f.size > 0
      );
      for (const f of files.slice(0, 3)) {
        customPhotoUrls.push(await saveUploadFile(f));
      }
    } else {
      payload = await req.json();
    }

    if (!payload.customTitle || !payload.customDescription) {
      return json({ message: 'Please enter a problem title and detailed description.' }, 400);
    }
    if (!['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CLEANING', 'CARPENTRY'].includes(payload.tradeRole)) {
      return json({ message: 'Please choose a valid repair trade category.' }, 400);
    }

    const rawExtra = payload.requestedExtraWork ?? payload.extraWorkItems;
    const parsedExtra =
      typeof rawExtra === 'string'
        ? JSON.parse(rawExtra || '[]')
        : Array.isArray(rawExtra)
        ? rawExtra
        : [];

    const out = await createBookingDoc({
      user,
      tradeRole: payload.tradeRole,
      serviceId: null,
      basePrice: CUSTOM_VISIT_BASE_FEE,
      isCustom: true,
      customTitle: String(payload.customTitle).trim(),
      customDescription: String(payload.customDescription).trim(),
      additionalInstructions: String(payload.additionalInstructions || '').trim(),
      customPhotoUrls,
      address: payload.address,
      lat: payload.lat,
      lng: payload.lng,
      scopeAccepted: payload.scopeAccepted === true || payload.scopeAccepted === 'true',
      preferredTechnicianId: payload.preferredTechnicianId || null,
      extraWorkItems: parsedExtra,
      extraWorkNote: payload.extraWorkNote,
      liveLocationConsent: payload.liveLocationConsent === true || payload.liveLocationConsent === 'true',
    });
    return out.error || out.response;
  }

  const bookingMatch = pathname.match(/^\/api\/bookings\/([^/]+)\/([^/]+)$/);
  if (bookingMatch) {
    const [, bookingId, action] = bookingMatch;
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);

    if (method === 'PATCH' && action === 'location-sharing') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.homeownerId) !== user._id.toString()) {
        return json({ message: 'Not your booking.' }, 403);
      }
      const body = await req.json().catch(() => ({}));
      const active = Boolean(body?.active);
      if (!active) {
        booking.liveLocationConsent = false;
        booking.locationSharingActive = false;
        booking.userLiveLocation = undefined;
        booking.timeline.push({ label: 'Customer stopped live location sharing.' });
        await booking.save();
        return json({ booking: await formatMongoBooking(booking._id, user) });
      }
      if (!ASSIGNED_SHARING_STATUSES.includes(booking.status)) {
        return json(
          { message: 'Live location sharing activates only once a worker is assigned and before completion.' },
          400
        );
      }
      booking.liveLocationConsent = true;
      booking.locationSharingActive = true;
      const lat = Number(body?.lat);
      const lng = Number(body?.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        booking.userLiveLocation = { type: 'Point', coordinates: [lng, lat], updatedAt: new Date() };
      }
      booking.timeline.push({ label: 'Customer explicitly enabled live location sharing for assigned worker.' });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'PATCH' && action === 'live-location') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.homeownerId) !== user._id.toString()) {
        return json({ message: 'Not your booking.' }, 403);
      }
      if (
        !ASSIGNED_SHARING_STATUSES.includes(booking.status) ||
        !booking.locationSharingActive ||
        !booking.liveLocationConsent
      ) {
        return json(
          {
            message:
              'Live location sharing is not active (requires worker assignment and your explicit sharing consent).',
          },
          400
        );
      }
      const body = await req.json();
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return json({ message: 'Valid lat and lng are required.' }, 400);
      }
      booking.userLiveLocation = { type: 'Point', coordinates: [lng, lat], updatedAt: new Date() };
      if (typeof body.address === 'string' && body.address.trim()) {
        booking.serviceLocation.address = body.address.trim();
      }
      await booking.save();
      user.location = { type: 'Point', coordinates: [lng, lat] };
      await user.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'PATCH' && action === 'accept') {
      if (user.role !== 'technician') return json({ message: 'Technicians only.' }, 403);
      if (!user.isVerified) {
        return json(
          { message: 'Your KYC verification is pending Manager approval before you can accept jobs.' },
          403
        );
      }
      if (!user.isOnline) {
        return json({ message: 'Switch to Online mode before accepting jobs.' }, 400);
      }

      const preCheck = await Booking.findById(bookingId);
      if (preCheck && preCheck.status === 'REQUESTED') {
        if (preCheck.preferredTechnicianId && String(preCheck.preferredTechnicianId) !== user._id.toString()) {
          return json({ message: 'Customer specifically booked another nearby worker for this job.' }, 403);
        }
      }

      const updated = await Booking.findOneAndUpdate(
        {
          _id: bookingId,
          status: 'REQUESTED',
          tradeRole: user.tradeRole,
          rejectedByTechnicianIds: { $ne: user._id },
          $or: [{ preferredTechnicianId: null }, { preferredTechnicianId: user._id }],
        },
        {
          $set: {
            status: 'ASSIGNED',
            technicianId: user._id,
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
          $push: { timeline: { label: `Accepted by ${user.name} (atomic lock)` } },
        },
        { new: true }
      );
      if (!updated) {
        return json(
          { message: 'Too late! This job was already claimed by another verified worker or cancelled.' },
          409
        );
      }
      return json({ booking: await formatMongoBooking(updated._id, user) });
    }

    if (method === 'PATCH' && action === 'reject') {
      if (user.role !== 'technician') return json({ message: 'Technicians only.' }, 403);
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (booking.status !== 'REQUESTED') {
        return json({ message: 'Only pending requests can be rejected.' }, 400);
      }
      if (!booking.rejectedByTechnicianIds.some((id) => String(id) === user._id.toString())) {
        booking.rejectedByTechnicianIds.push(user._id);
      }
      if (booking.preferredTechnicianId && String(booking.preferredTechnicianId) === user._id.toString()) {
        booking.preferredTechnicianId = null;
        booking.timeline.push({
          label: `${user.name} declined direct request — opened to other nearby workers`,
        });
      } else {
        booking.timeline.push({ label: `${user.name} declined request` });
      }
      await booking.save();
      return json({ rejected: true, bookingId: booking._id });
    }

    if (method === 'PATCH' && action === 'cancel') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.homeownerId) !== user._id.toString()) {
        return json({ message: 'Not your booking.' }, 403);
      }
      if (['COMPLETED', 'CANCELLED'].includes(booking.status)) {
        return json({ message: `Booking is already ${booking.status.toLowerCase()}.` }, 400);
      }
      const body = await req.json().catch(() => ({}));
      const reason = String(body?.reason || body?.cancellationReason || 'Cancelled by customer').trim();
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
      booking.timeline.push({
        label: `Cancelled by customer (${reason}) — escrow refunded & location sharing stopped`,
      });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'PATCH' && action === 'arrive') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.technicianId) !== user._id.toString()) {
        return json({ message: 'You are not assigned to this booking.' }, 403);
      }
      if (booking.status !== 'ASSIGNED') {
        return json({ message: `Cannot mark arrival from status ${booking.status}.` }, 400);
      }
      const body = await req.json().catch(() => ({}));
      let techCoords = user.location.coordinates;
      if (Number.isFinite(Number(body.lat)) && Number.isFinite(Number(body.lng))) {
        techCoords = [Number(body.lng), Number(body.lat)];
        user.location = { type: 'Point', coordinates: techCoords };
        await user.save();
      }

      const targetCoords =
        booking.userLiveLocation?.coordinates?.length === 2
          ? booking.userLiveLocation.coordinates
          : booking.serviceLocation?.coordinates;

      let distanceMeters = null;
      if (Array.isArray(targetCoords) && targetCoords.length === 2) {
        distanceMeters = haversineDistanceMeters(techCoords, targetCoords);
        if (distanceMeters > MAX_ARRIVAL_METERS && !booking.preferredTechnicianId) {
          return json(
            {
              message: `Geofence blocked: Your GPS is ${distanceMeters}m away from the customer's location (must be within ${MAX_ARRIVAL_METERS}m).`,
              distanceMeters,
            },
            400
          );
        }
      }
      booking.status = 'ARRIVED';
      booking.timeline.push({
        label: Number.isFinite(distanceMeters)
          ? `Technician arrived (${distanceMeters}m from address)`
          : 'Technician arrived at customer English address',
      });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user), distanceMeters });
    }

    if (method === 'POST' && action === 'before-photo') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.technicianId) !== user._id.toString()) {
        return json({ message: 'Not assigned to this booking.' }, 403);
      }
      if (booking.status !== 'ARRIVED') {
        return json({ message: 'You must mark arrival before uploading the Before Photo.' }, 400);
      }
      const fd = await req.formData();
      const photoUrl = await saveUploadFile(fd.get('photo'));
      booking.beforePhotoUrl = photoUrl;
      booking.beforePhotoMeta = {
        lat: user.location.coordinates[1],
        lng: user.location.coordinates[0],
        capturedAt: new Date(),
      };
      booking.status = 'IN_PROGRESS';
      booking.timeline.push({ label: 'Before Photo uploaded — repair started' });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'POST' && action === 'addon') {
      const booking = await Booking.findById(bookingId).populate('serviceId');
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.technicianId) !== user._id.toString()) {
        return json({ message: 'Not assigned to this booking.' }, 403);
      }
      if (booking.status !== 'IN_PROGRESS') {
        return json({ message: 'Spare parts can only be requested while repair is In Progress.' }, 400);
      }
      const { addOnName } = await req.json();
      const allowedList = booking.serviceId?.allowedAddOns || extraWorkCatalog[booking.tradeRole] || [];
      const allowedItem = allowedList.find((a) => a.name === addOnName);
      if (!allowedItem) {
        return json({ message: 'Only parts/work from the fixed Admin-capped rate card are allowed.' }, 400);
      }
      booking.pendingAddOn = { name: allowedItem.name, price: allowedItem.price };
      booking.status = 'ADDON_PENDING';
      booking.timeline.push({
        label: `Spare part / extra work requested: ${allowedItem.name} (₹${allowedItem.price})`,
      });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'POST' && action === 'propose-price') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.technicianId) !== user._id.toString()) {
        return json({ message: 'Not assigned to this booking.' }, 403);
      }
      if (!['ARRIVED', 'IN_PROGRESS'].includes(booking.status)) {
        return json(
          { message: 'Price proposal can only be sent after arrival or during repair.' },
          400
        );
      }
      const body = await req.json();
      const title = String(body.description || body.title || '').trim();
      const price = Number(body.price);
      if (!title || !Number.isFinite(price) || price <= 0 || price > 25000) {
        return json(
          { message: 'Provide a valid work description and price between ₹1 and ₹25,000.' },
          400
        );
      }
      booking.pendingAddOn = { name: `Proposed Work: ${title}`, price: Math.round(price) };
      booking.status = 'ADDON_PENDING';
      booking.timeline.push({
        label: `Worker proposed revised extra/custom charge: ${title} (₹${Math.round(price)})`,
      });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'PATCH' && action === 'addon-respond') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.homeownerId) !== user._id.toString()) {
        return json({ message: 'Not your booking.' }, 403);
      }
      if (booking.status !== 'ADDON_PENDING' || !booking.pendingAddOn) {
        return json({ message: 'No pending spare part or extra charge request.' }, 400);
      }
      const { approve } = await req.json();
      const part = booking.pendingAddOn;
      if (approve) {
        booking.approvedAddOns.push({ name: part.name, price: part.price });
        booking.totalAmount += part.price;
        booking.timeline.push({
          label: `Customer approved charge: ${part.name} (+₹${part.price} added to escrow)`,
        });
      } else {
        booking.timeline.push({ label: `Customer rejected additional charge: ${part.name}` });
      }
      booking.pendingAddOn = null;
      booking.status = booking.beforePhotoUrl ? 'IN_PROGRESS' : 'ARRIVED';
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'POST' && action === 'verify-otp') {
      const booking = await Booking.findById(bookingId).select('+otpHash +otpPlainForOwner');
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.technicianId) !== user._id.toString()) {
        return json({ message: 'Not assigned to this booking.' }, 403);
      }
      if (!['ASSIGNED', 'ARRIVED'].includes(booking.status)) {
        return json({ message: `Cannot verify Start OTP from status ${booking.status}.` }, 400);
      }
      if (booking.otpInvalidated || !booking.otpHash) {
        return json({ message: 'This booking OTP has already been verified or invalidated.' }, 400);
      }
      const body = await req.json().catch(() => ({}));
      const otp = String(body.otp || '').trim();
      if (!/^\d{4}$/.test(otp)) {
        return json({ message: 'Enter the valid 4-digit Start OTP from the customer.' }, 400);
      }
      if (booking.otpAttempts >= 3) {
        return json({ message: 'Maximum OTP attempts (3) reached.' }, 429);
      }
      if (
        booking.otpLastAttemptAt &&
        Date.now() - new Date(booking.otpLastAttemptAt).getTime() < OTP_ATTEMPT_COOLDOWN_MS
      ) {
        return json(
          { message: 'Too many rapid OTP verification attempts. Wait 3 seconds before retrying.' },
          429
        );
      }
      const isMatch = await bcrypt.compare(otp, booking.otpHash);
      if (!isMatch) {
        booking.otpAttempts += 1;
        booking.otpLastAttemptAt = new Date();
        await booking.save();
        return json(
          { message: `Incorrect 4-digit Start OTP (${Math.max(0, 3 - booking.otpAttempts)} attempts remaining).` },
          400
        );
      }
      booking.otpVerified = true;
      booking.otpVerifiedAt = new Date();
      booking.otpInvalidated = true;
      booking.otpHash = null;
      booking.otpPlainForOwner = null;
      booking.status = 'IN_PROGRESS';
      booking.timeline.push({ label: 'Customer 4-digit Start OTP verified — work is now In Progress' });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'POST' && action === 'collect-payment') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.technicianId) !== user._id.toString()) {
        return json({ message: 'Not assigned to this booking.' }, 403);
      }
      if (booking.status !== 'IN_PROGRESS') {
        return json(
          { message: `Finish Work & Collect Payment requires In Progress status (current: ${booking.status}).` },
          400
        );
      }
      const body = await req.json().catch(() => ({}));
      const paymentMethod = String(body.paymentMethod || '').toUpperCase().trim();
      if (!['ONLINE_QR', 'CASH'].includes(paymentMethod)) {
        return json({ message: 'Payment method must be ONLINE_QR or CASH.' }, 400);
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
      await User.findByIdAndUpdate(user._id, { $inc: { completedJobsCount: 1 } });
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'POST' && action === 'complete') {
      const booking = await Booking.findById(bookingId).select('+otpHash +otpPlainForOwner');
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.technicianId) !== user._id.toString()) {
        return json({ message: 'Not assigned to this booking.' }, 403);
      }
      if (booking.status !== 'IN_PROGRESS') {
        return json({ message: `Cannot complete job from status ${booking.status}.` }, 400);
      }
      if (!booking.beforePhotoUrl) {
        return json({ message: 'Before Photo is mandatory before completion.' }, 400);
      }
      if (booking.otpInvalidated || !booking.otpHash) {
        return json({ message: 'This booking OTP has already been invalidated.' }, 400);
      }
      const fd = await req.formData();
      const otp = String(fd.get('otp') || '').trim();
      if (!/^\d{4}$/.test(otp)) {
        return json({ message: 'Enter the valid 4-digit Secret Code from the customer.' }, 400);
      }
      if (booking.otpAttempts >= 3) {
        return json(
          {
            message:
              'Maximum OTP attempts (3) reached. Use "Customer Refusing Secret Code — Report Problem" to escalate to Manager.',
          },
          429
        );
      }
      if (
        booking.otpLastAttemptAt &&
        Date.now() - new Date(booking.otpLastAttemptAt).getTime() < OTP_ATTEMPT_COOLDOWN_MS
      ) {
        return json(
          { message: 'Too many rapid OTP verification attempts. Wait 3 seconds before retrying.' },
          429
        );
      }
      const isMatch = await bcrypt.compare(otp, booking.otpHash);
      if (!isMatch) {
        booking.otpAttempts += 1;
        booking.otpLastAttemptAt = new Date();
        await booking.save();
        return json(
          { message: `Incorrect 4-digit Secret Code (${3 - booking.otpAttempts} attempts remaining).` },
          400
        );
      }
      const photoUrl = await saveUploadFile(fd.get('photo'));
      booking.afterPhotoUrl = photoUrl;
      booking.afterPhotoMeta = {
        lat: user.location.coordinates[1],
        lng: user.location.coordinates[0],
        capturedAt: new Date(),
      };
      booking.status = 'COMPLETED';
      booking.completedAt = new Date();
      booking.paymentStatus = 'RELEASED_TO_TECH';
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
      await User.findByIdAndUpdate(user._id, { $inc: { completedJobsCount: 1 } });
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'POST' && action === 'dispute-otp') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.technicianId) !== user._id.toString()) {
        return json({ message: 'Not assigned to this booking.' }, 403);
      }
      if (!['IN_PROGRESS', 'ADDON_PENDING'].includes(booking.status)) {
        return json({ message: 'OTP dispute can only be triggered during active repair.' }, 400);
      }
      const fd = await req.formData();
      const photoUrl = await saveUploadFile(fd.get('photo'));
      booking.afterPhotoUrl = photoUrl;
      booking.afterPhotoMeta = {
        lat: user.location.coordinates[1],
        lng: user.location.coordinates[0],
        capturedAt: new Date(),
      };
      booking.pendingAddOn = null;
      booking.status = 'OTP_DISPUTE_HOLD';
      booking.paymentStatus = 'DISPUTE_FROZEN';
      booking.scopeRefusalFlag = true;
      booking.locationSharingActive = false;
      booking.userLiveLocation = undefined;
      booking.disputeReason =
        String(fd.get('reason') || '').trim() ||
        'Customer demanded unbooked free extra work and withheld the 4-digit Secret Code.';
      booking.timeline.push({
        label: 'Worker uploaded After Photo & reported Secret Code refusal — escalated to Manager',
      });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'POST' && action === 'rate') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.homeownerId) !== user._id.toString()) {
        return json({ message: 'Not your booking.' }, 403);
      }
      if (!['COMPLETED', 'OTP_DISPUTE_HOLD'].includes(booking.status)) {
        return json({ message: 'You can only rate finished or disputed jobs.' }, 400);
      }
      if (booking.rating !== null) {
        return json({ message: 'You have already submitted a rating for this repair.' }, 400);
      }
      const { rating, comment } = await req.json();
      const numRating = Number(rating);
      if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
        return json({ message: 'Rating must be between 1 and 5 stars.' }, 400);
      }
      const isRevengeRating = booking.scopeRefusalFlag && numRating < 3;
      booking.rating = numRating;
      booking.ratingComment = (comment || '').trim();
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
          tech.ratingAverage = Number(((tech.ratingAverage * count + numRating) / (count + 1)).toFixed(2));
          tech.ratingCount = count + 1;
          await tech.save();
        }
      }
      return json({ booking: await formatMongoBooking(booking._id, user), quarantined: isRevengeRating });
    }

    if (method === 'POST' && action === 'messages') {
      const booking = await Booking.findById(bookingId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      const uid = user._id.toString();
      const isAllowed =
        String(booking.homeownerId) === uid ||
        (booking.technicianId && String(booking.technicianId) === uid) ||
        user.role === 'admin';
      if (!isAllowed) return json({ message: 'Not authorized to message on this booking.' }, 403);

      const { text } = await req.json();
      const cleanText = String(text || '').trim();
      if (!cleanText) return json({ message: 'Message cannot be empty.' }, 400);
      booking.messages.push({
        senderId: user._id,
        senderName: user.name,
        senderRole: user.role,
        text: cleanText,
        createdAt: new Date(),
      });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) }, 201);
    }
  }

  if (method === 'GET' && pathname === '/api/admin/overview') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    if (user.role !== 'admin') return json({ message: 'Access forbidden for your role' }, 403);

    const [technicians, bookings] = await Promise.all([
      User.find({ role: 'technician' }).sort({ isVerified: 1, createdAt: -1 }),
      Booking.find({})
        .populate('homeownerId', 'name email phone subscriptionPlan addressLabel')
        .populate('technicianId', 'name email phone tradeRole ratingAverage completedJobsCount')
        .populate('serviceId')
        .sort({ createdAt: -1 }),
    ]);

    const cleanBookings = bookings.map((b) => sanitizeMongoBooking(b.toObject(), user));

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

    return json({ stats, technicians, disputes, bookings: cleanBookings });
  }

  const techVerifyMatch = pathname.match(/^\/api\/admin\/technicians\/([^/]+)\/verify$/);
  if (method === 'PATCH' && techVerifyMatch) {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    if (user.role !== 'admin') return json({ message: 'Admin only' }, 403);
    const tech = await User.findOne({ _id: techVerifyMatch[1], role: 'technician' });
    if (!tech) return json({ message: 'Technician not found' }, 404);
    const body = await req.json().catch(() => ({}));
    tech.isVerified = body.isVerified !== undefined ? Boolean(body.isVerified) : true;
    await tech.save();
    return json({ technician: sanitizeUser(tech) });
  }

  const resolveMatch = pathname.match(/^\/api\/admin\/bookings\/([^/]+)\/resolve-dispute$/);
  if (method === 'PATCH' && resolveMatch) {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    if (user.role !== 'admin') return json({ message: 'Admin only' }, 403);
    const booking = await Booking.findById(resolveMatch[1]);
    if (!booking) return json({ message: 'Booking not found' }, 404);
    if (booking.status !== 'OTP_DISPUTE_HOLD') {
      return json({ message: 'Booking is not currently in OTP dispute hold.' }, 400);
    }
    const body = await req.json().catch(() => ({}));
    booking.status = 'COMPLETED';
    booking.completedAt = new Date();
    booking.paymentStatus = 'RELEASED_TO_TECH';
    booking.otpPlainForOwner = null;
    booking.otpHash = null;
    booking.otpInvalidated = true;
    booking.locationSharingActive = false;
    booking.userLiveLocation = undefined;
    booking.disputeResolvedNote =
      (body.note || '').trim() ||
      'Manager verified Before & After photo evidence. Scope honored; payout released to worker.';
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
    return json({ booking: await formatMongoBooking(booking._id, user) });
  }

  // Unified REST routes: PATCH /api/bookings/:id and DELETE /api/bookings/:id
  const restBookingMatch = pathname.match(/^\/api\/bookings\/([^/]+)$/);
  if (restBookingMatch && (method === 'PATCH' || method === 'DELETE')) {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    const targetId = restBookingMatch[1];

    if (method === 'DELETE') {
      const booking = await Booking.findById(targetId);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      if (String(booking.homeownerId) !== user._id.toString() && user.role !== 'admin') {
        return json({ message: 'Only the booking owner can cancel/delete this booking.' }, 403);
      }
      if (!['REQUESTED', 'ASSIGNED', 'ARRIVED'].includes(booking.status)) {
        return json(
          { message: `Cannot cancel or delete booking once status is ${booking.status}.` },
          400
        );
      }
      const body = await req.json().catch(() => ({}));
      const reason = String(body?.reason || url.searchParams.get('reason') || 'Cancelled by customer').trim();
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
      return json({ deleted: true, booking: await formatMongoBooking(booking._id, user) });
    }

    // PATCH /api/bookings/:id
    const booking = await Booking.findById(targetId).select('+otpHash +otpPlainForOwner');
    if (!booking) return json({ message: 'Booking not found' }, 404);
    const body = await req.json().catch(() => ({}));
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
    const rawStatus = body?.status ? String(body.status).trim().toUpperCase() : '';
    const nextStatus = rawStatus ? STATUS_ALIASES[rawStatus] : '';
    if (rawStatus && !nextStatus) {
      return json({ message: `Invalid booking status "${body.status}".` }, 400);
    }

    const uid = user._id.toString();
    const isOwner = String(booking.homeownerId) === uid;
    const isTech = user.role === 'technician';
    const isAssignedTech = booking.technicianId && String(booking.technicianId) === uid;
    const isAdmin = user.role === 'admin';

    if (nextStatus === 'ASSIGNED' || (!nextStatus && body?.technicianId)) {
      if (!isTech && !isAdmin) {
        return json({ message: 'Only verified technicians or admin can assign jobs.' }, 403);
      }
      if (isTech && (!user.isVerified || !user.isOnline)) {
        return json({ message: 'Verified online technician status required.' }, 400);
      }
      booking.technicianId = body?.technicianId || user._id;
      booking.status = 'ASSIGNED';
      booking.locationSharingActive = Boolean(booking.liveLocationConsent);
      booking.timeline.push({ label: `Assigned to ${body?.technicianName || user.name}` });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (nextStatus === 'ARRIVED') {
      if (!isAssignedTech && !isAdmin) {
        return json({ message: 'Only the assigned worker can mark arrival.' }, 403);
      }
      booking.status = 'ARRIVED';
      booking.timeline.push({ label: 'Technician arrived at customer location' });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (nextStatus === 'IN_PROGRESS') {
      if (!isAssignedTech && !isAdmin) {
        return json({ message: 'Only the assigned worker can verify OTP and start work.' }, 403);
      }
      if (!['ASSIGNED', 'ARRIVED'].includes(booking.status)) {
        return json({ message: `Cannot transition to In Progress from ${booking.status}.` }, 400);
      }
      if (booking.otpInvalidated || !booking.otpHash) {
        return json({ message: 'This booking OTP has already been verified or invalidated.' }, 400);
      }
      const otp = String(body?.otp || '').trim();
      if (!/^\d{4}$/.test(otp)) {
        return json({ message: 'Valid 4-digit Start OTP is required to begin work.' }, 400);
      }
      if (booking.otpAttempts >= 3) {
        return json({ message: 'Maximum OTP attempts (3) reached.' }, 429);
      }
      if (
        booking.otpLastAttemptAt &&
        Date.now() - new Date(booking.otpLastAttemptAt).getTime() < OTP_ATTEMPT_COOLDOWN_MS
      ) {
        return json({ message: 'Too many rapid OTP attempts. Wait 3 seconds.' }, 429);
      }
      const isMatch = await bcrypt.compare(otp, booking.otpHash);
      if (!isMatch) {
        booking.otpAttempts += 1;
        booking.otpLastAttemptAt = new Date();
        await booking.save();
        return json(
          { message: `Incorrect 4-digit Start OTP (${Math.max(0, 3 - booking.otpAttempts)} attempts remaining).` },
          400
        );
      }
      booking.otpVerified = true;
      booking.otpVerifiedAt = new Date();
      booking.otpInvalidated = true;
      booking.otpHash = null;
      booking.otpPlainForOwner = null;
      booking.status = 'IN_PROGRESS';
      booking.timeline.push({ label: 'Customer 4-digit Start OTP verified — work is now In Progress' });
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (nextStatus === 'COMPLETED') {
      if (!isAssignedTech && !isAdmin) {
        return json({ message: 'Only the assigned worker can complete this job.' }, 403);
      }
      if (booking.status !== 'IN_PROGRESS') {
        return json({ message: `Cannot complete booking from status ${booking.status}.` }, 400);
      }
      const rawPay = String(body?.paymentMethod || '').trim().toUpperCase();
      const paymentMethod = PAYMENT_ALIASES[rawPay];
      if (!paymentMethod) {
        return json({ message: 'Valid paymentMethod ("Online QR" or "Cash") is required.' }, 400);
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
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (nextStatus === 'CANCELLED') {
      if (!isOwner && !isAdmin) {
        return json({ message: 'Only the booking owner can cancel this booking.' }, 403);
      }
      if (['COMPLETED', 'CANCELLED'].includes(booking.status)) {
        return json({ message: `Booking is already ${booking.status.toLowerCase()}.` }, 400);
      }
      const reason = String(body?.reason || body?.cancellationReason || 'Cancelled by customer').trim();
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
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    return json({ message: 'No supported booking update fields provided.' }, 400);
  }

  return json({ message: `Route not found: ${method} ${pathname}` }, 404);
}
