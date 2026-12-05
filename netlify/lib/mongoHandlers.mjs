import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  User,
  ServiceCatalog,
  Booking,
  seedMongoDatabase,
  formatMongoBooking,
} from './mongoAdapter.mjs';

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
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

export async function handleMongoRoute({
  req,
  url,
  pathname,
  method,
  jwtSecret,
  tradeRules,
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
    const services = await ServiceCatalog.find(filter).sort({ tradeRole: 1, fixedPrice: 1 });
    return json({ services, tradeRules });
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
      !['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CARPENTRY'].includes(tradeRole)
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

    const nearbyWorkers = withDist.filter((t) => t.distanceMeters <= 15000);
    return json({
      nearbyWorkers,
      withinRangeCount: nearbyWorkers.length,
      nearestDistanceMeters: withDist[0]?.distanceMeters ?? null,
      maxDistanceMeters: 15000,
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
      const bookings = docs.map((d) => {
        const obj = d.toObject();
        delete obj.otpHash;
        return obj;
      });
      return json({ bookings });
    }

    if (user.role === 'technician') {
      const assignedDocs = await Booking.find({ technicianId: user._id })
        .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
        .populate(
          'technicianId',
          'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location'
        )
        .populate('serviceId')
        .sort({ createdAt: -1 });

      let availableJobs = [];
      if (user.isVerified && user.isOnline && user.tradeRole !== 'NONE') {
        const nearbyDocs = await Booking.find({
          status: 'REQUESTED',
          tradeRole: user.tradeRole,
          $or: [{ preferredTechnicianId: null }, { preferredTechnicianId: user._id }],
          serviceLocation: {
            $near: {
              $geometry: { type: 'Point', coordinates: user.location.coordinates },
              $maxDistance: 15000,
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
            user.location.coordinates,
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
      return json({ assignedBookings, availableJobs });
    }

    const allDocs = await Booking.find({})
      .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
      .populate(
        'technicianId',
        'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location'
      )
      .populate('serviceId')
      .sort({ createdAt: -1 });
    const bookings = allDocs.map((d) => {
      const obj = d.toObject();
      delete obj.otpHash;
      delete obj.otpPlainForOwner;
      return obj;
    });
    return json({ bookings });
  }

  if (method === 'POST' && pathname === '/api/bookings') {
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);
    if (user.role !== 'homeowner') return json({ message: 'Only homeowners can create bookings.' }, 403);

    const { serviceId, address, lat, lng, scopeAccepted, preferredTechnicianId } = await req.json();
    if (!scopeAccepted) {
      return json(
        {
          message:
            'You must tick the Scope-Lock agreement confirming the worker will only perform the booked task.',
        },
        400
      );
    }

    const service = await ServiceCatalog.findById(serviceId);
    if (!service) return json({ message: 'Selected repair service not found.' }, 404);

    const coords = [
      Number.isFinite(Number(lng)) ? Number(lng) : user.location.coordinates[0],
      Number.isFinite(Number(lat)) ? Number(lat) : user.location.coordinates[1],
    ];
    const cleanAddress = (address || user.addressLabel || 'Jaipur, Rajasthan').trim();

    const allTradeTechs = await User.find({
      role: 'technician',
      tradeRole: service.tradeRole,
      isVerified: true,
      isOnline: true,
    }).select('_id name location');

    const nearbyTechs = allTradeTechs.filter(
      (t) => haversineDistanceMeters(t.location.coordinates, coords) <= 15000
    );

    if (nearbyTechs.length === 0) {
      const nearestMeters = allTradeTechs
        .map((t) => haversineDistanceMeters(t.location.coordinates, coords))
        .sort((a, b) => a - b)[0];
      const distText = Number.isFinite(nearestMeters)
        ? `Nearest verified worker is ${(nearestMeters / 1000).toFixed(1)} km away (limit: 15 km).`
        : 'No verified online workers are currently available in this trade (check Manager KYC or worker Online status).';
      return json(
        {
          message: `Cannot book: No verified ${service.tradeRole} worker is nearby your location. ${distText}`,
        },
        400
      );
    }

    let chosenTech = null;
    if (preferredTechnicianId) {
      chosenTech = nearbyTechs.find((t) => t._id.toString() === String(preferredTechnicianId));
      if (!chosenTech) {
        return json(
          {
            message:
              'The selected worker is either offline, unverified, or more than 15 km away from your location.',
          },
          400
        );
      }
    }

    const basePrice = service.fixedPrice;
    const discountAmount = user.subscriptionPlan === 'preventive_pro' ? Math.round(basePrice * 0.15) : 0;
    const totalAmount = basePrice - discountAmount;
    const otpPlain = String(Math.floor(1000 + Math.random() * 9000));
    const otpHash = await bcrypt.hash(otpPlain, 8);

    const booking = await Booking.create({
      homeownerId: user._id,
      preferredTechnicianId: chosenTech ? chosenTech._id : null,
      serviceId: service._id,
      tradeRole: service.tradeRole,
      serviceLocation: { type: 'Point', coordinates: coords, address: cleanAddress },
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

    const formatted = await formatMongoBooking(booking._id, user);
    return json({ booking: formatted, matchedTechniciansCount: chosenTech ? 1 : nearbyTechs.length }, 201);
  }

  const bookingMatch = pathname.match(/^\/api\/bookings\/([^/]+)\/([^/]+)$/);
  if (bookingMatch) {
    const [, bookingId, action] = bookingMatch;
    const user = await getAuthUser(req, jwtSecret);
    if (!user) return json({ message: 'Authentication required' }, 401);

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
        const dist = haversineDistanceMeters(
          user.location.coordinates,
          preCheck.serviceLocation.coordinates
        );
        if (dist > 15000) {
          return json(
            {
              message: `Proximity check failed: This customer is ${(dist / 1000).toFixed(1)} km away (must be within 15 km).`,
            },
            400
          );
        }
      }

      const updated = await Booking.findOneAndUpdate(
        {
          _id: bookingId,
          status: 'REQUESTED',
          tradeRole: user.tradeRole,
          $or: [{ preferredTechnicianId: null }, { preferredTechnicianId: user._id }],
        },
        {
          $set: { status: 'ASSIGNED', technicianId: user._id },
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
      if (body.demoBypass) {
        const [custLng, custLat] = booking.serviceLocation.coordinates;
        techCoords = [custLng + 0.0001, custLat + 0.00008];
        user.location = { type: 'Point', coordinates: techCoords };
        await user.save();
      } else if (Number.isFinite(Number(body.lat)) && Number.isFinite(Number(body.lng))) {
        techCoords = [Number(body.lng), Number(body.lat)];
        user.location = { type: 'Point', coordinates: techCoords };
        await user.save();
      }

      const distanceMeters = haversineDistanceMeters(techCoords, booking.serviceLocation.coordinates);
      if (!body.demoBypass && distanceMeters > 100) {
        return json(
          {
            message: `Geofence blocked: You are ${distanceMeters}m away from the customer's house (must be within 100m). Use "Pretend I Am at the Door" to test on laptop.`,
            distanceMeters,
          },
          400
        );
      }
      booking.status = 'ARRIVED';
      booking.timeline.push({
        label: body.demoBypass
          ? 'Technician arrived at doorstep (Doorstep GPS simulated)'
          : `Technician arrived within ${distanceMeters}m geofence`,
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
      const allowedItem = booking.serviceId.allowedAddOns.find((a) => a.name === addOnName);
      if (!allowedItem) {
        return json({ message: 'Only spare parts from the fixed Admin-capped rate card are allowed.' }, 400);
      }
      booking.pendingAddOn = { name: allowedItem.name, price: allowedItem.price };
      booking.status = 'ADDON_PENDING';
      booking.timeline.push({ label: `Spare part requested: ${allowedItem.name} (₹${allowedItem.price})` });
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
        return json({ message: 'No pending spare part request to respond to.' }, 400);
      }
      const { approve } = await req.json();
      const part = booking.pendingAddOn;
      if (approve) {
        booking.approvedAddOns.push({ name: part.name, price: part.price });
        booking.totalAmount += part.price;
        booking.timeline.push({
          label: `Customer approved spare part: ${part.name} (+₹${part.price} added to escrow)`,
        });
      } else {
        booking.timeline.push({ label: `Customer declined spare part: ${part.name}` });
      }
      booking.pendingAddOn = null;
      booking.status = 'IN_PROGRESS';
      await booking.save();
      return json({ booking: await formatMongoBooking(booking._id, user) });
    }

    if (method === 'POST' && action === 'complete') {
      const booking = await Booking.findById(bookingId).select('+otpHash');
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
      const isMatch = await bcrypt.compare(otp, booking.otpHash);
      if (!isMatch) {
        booking.otpAttempts += 1;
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
      booking.paymentStatus = 'RELEASED_TO_TECH';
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
    booking.paymentStatus = 'RELEASED_TO_TECH';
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
    return json({ booking });
  }

  return json({ message: `Route not found: ${method} ${pathname}` }, 404);
}
