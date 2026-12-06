import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../../server/models/User.js';
import ServiceCatalog from '../../server/models/ServiceCatalog.js';
import Booking from '../../server/models/Booking.js';

let connectPromise = null;

export function getMongoUri() {
  return (
    (typeof Netlify !== 'undefined' && Netlify.env?.get('MONGODB_URI')) ||
    process.env.MONGODB_URI ||
    ''
  ).trim();
}

export async function ensureMongoConnected(servicesTemplate) {
  const uri = getMongoUri();
  if (!uri) return false;

  if (mongoose.connection.readyState === 1) {
    return true;
  }

  if (!connectPromise) {
    connectPromise = mongoose
      .connect(uri, {
        serverSelectionTimeoutMS: 6000,
        bufferCommands: false,
      })
      .then(async () => {
        const count = await User.countDocuments();
        if (count === 0 && servicesTemplate) {
          await seedMongoDatabase(servicesTemplate);
        } else if (servicesTemplate) {
          const svcCount = await ServiceCatalog.countDocuments();
          if (svcCount < servicesTemplate.length) {
            for (const svc of servicesTemplate) {
              await ServiceCatalog.findOneAndUpdate(
                { tradeRole: svc.tradeRole, title: svc.title },
                { $setOnInsert: svc },
                { upsert: true }
              );
            }
          }
          const hasCleaningTech = await User.exists({ email: 'cleaning@fixflow.in' });
          if (!hasCleaningTech) {
            await User.create({
              name: 'Deep Cleaning Specialist',
              email: 'cleaning@fixflow.in',
              password: 'password123',
              phone: '+91 98290 11005',
              role: 'technician',
              tradeRole: 'CLEANING',
              isVerified: true,
              isOnline: true,
              ratingAverage: 4.9,
              ratingCount: 31,
              completedJobsCount: 31,
              addressLabel: 'C-Scheme, Ashok Marg, Jaipur',
              kycDocumentNote: 'Verified Hygiene & Steam Clean Crew #RJ-CL-308',
              location: { type: 'Point', coordinates: [75.7873, 26.9124] },
            });
          }
        }
        return true;
      })
      .catch((err) => {
        connectPromise = null;
        throw err;
      });
  }

  return connectPromise;
}

export async function seedMongoDatabase(servicesTemplate) {
  const tpl = servicesTemplate || [];

  await Promise.all([
    Booking.deleteMany({}),
    ServiceCatalog.deleteMany({}),
    User.deleteMany({}),
  ]);

  const admin = await User.create({
    name: 'Manager',
    email: 'admin@fixflow.in',
    password: 'password123',
    phone: '+91 98290 00001',
    role: 'admin',
    tradeRole: 'NONE',
    isVerified: true,
    isOnline: true,
    addressLabel: 'FixFlow Ops HQ, C-Scheme, Jaipur',
    location: { type: 'Point', coordinates: [75.7873, 26.9124] },
  });

  const homeownerPro = await User.create({
    name: 'Homeowner (Pro)',
    email: 'homeowner@fixflow.in',
    password: 'password123',
    phone: '+91 98290 22001',
    role: 'homeowner',
    tradeRole: 'NONE',
    isVerified: true,
    subscriptionPlan: 'preventive_pro',
    addressLabel: 'B-42, Malviya Nagar, Jaipur',
    location: { type: 'Point', coordinates: [75.824, 26.8549] },
  });

  await User.create({
    name: 'Homeowner (Standard)',
    email: 'homeowner2@fixflow.in',
    password: 'password123',
    phone: '+91 98290 22002',
    role: 'homeowner',
    tradeRole: 'NONE',
    isVerified: true,
    subscriptionPlan: 'none',
    addressLabel: '18, Vaishali Nagar, Jaipur',
    location: { type: 'Point', coordinates: [75.7441, 26.9114] },
  });

  await User.create({
    name: 'Plumber',
    email: 'plumber@fixflow.in',
    password: 'password123',
    phone: '+91 98290 11001',
    role: 'technician',
    tradeRole: 'PLUMBING',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.9,
    ratingCount: 42,
    completedJobsCount: 42,
    addressLabel: 'JLN Marg Sector 4, Jaipur',
    kycDocumentNote: 'Verified Plumber License #JPR-PL-892',
    location: { type: 'Point', coordinates: [75.812, 26.868] },
  });

  await User.create({
    name: 'Electrician',
    email: 'electrician@fixflow.in',
    password: 'password123',
    phone: '+91 98290 11002',
    role: 'technician',
    tradeRole: 'ELECTRICAL',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.8,
    ratingCount: 37,
    completedJobsCount: 37,
    addressLabel: 'Tonk Road, Bapu Nagar, Jaipur',
    kycDocumentNote: 'Verified Wireman Permit #RJ-EL-514',
    location: { type: 'Point', coordinates: [75.798, 26.885] },
  });

  const applianceTech = await User.create({
    name: 'AC & Appliance Repairer',
    email: 'appliance@fixflow.in',
    password: 'password123',
    phone: '+91 98290 11003',
    role: 'technician',
    tradeRole: 'APPLIANCE_HVAC',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.9,
    ratingCount: 29,
    completedJobsCount: 29,
    addressLabel: 'MI Road, Panch Batti, Jaipur',
    kycDocumentNote: 'Certified HVAC Tech #HV-2209',
    location: { type: 'Point', coordinates: [75.775, 26.905] },
  });

  await User.create({
    name: 'Deep Cleaning Specialist',
    email: 'cleaning@fixflow.in',
    password: 'password123',
    phone: '+91 98290 11005',
    role: 'technician',
    tradeRole: 'CLEANING',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.9,
    ratingCount: 31,
    completedJobsCount: 31,
    addressLabel: 'C-Scheme, Ashok Marg, Jaipur',
    kycDocumentNote: 'Verified Hygiene & Steam Clean Crew #RJ-CL-308',
    location: { type: 'Point', coordinates: [75.7873, 26.9124] },
  });

  await User.create({
    name: 'Carpenter',
    email: 'carpenter@fixflow.in',
    password: 'password123',
    phone: '+91 98290 11004',
    role: 'technician',
    tradeRole: 'CARPENTRY',
    isVerified: false,
    isOnline: true,
    ratingAverage: 4.8,
    ratingCount: 0,
    completedJobsCount: 0,
    addressLabel: 'Sodala Metro Pillar 92, Jaipur',
    kycDocumentNote: 'Aadhaar + Jaipur Woodcraft Guild ID #RJ-4418',
    location: { type: 'Point', coordinates: [75.7873, 26.9124] },
  });

  const createdServices = await ServiceCatalog.insertMany(tpl);
  const acService = createdServices.find((s) => s.tradeRole === 'APPLIANCE_HVAC');
  const basePrice = acService.fixedPrice;
  const discountAmount = Math.round(basePrice * 0.15);
  const totalAmount = basePrice - discountAmount;

  await Booking.create({
    homeownerId: homeownerPro._id,
    technicianId: applianceTech._id,
    serviceId: acService._id,
    tradeRole: acService.tradeRole,
    serviceLocation: {
      type: 'Point',
      coordinates: homeownerPro.location.coordinates,
      address: homeownerPro.addressLabel,
    },
    status: 'COMPLETED',
    completedAt: new Date(Date.now() - 86400000 * 3 + 3600000),
    locationSharingActive: false,
    scopeAcceptedByCustomer: true,
    basePrice,
    discountAmount,
    approvedAddOns: [],
    pendingAddOn: null,
    totalAmount,
    paymentStatus: 'RELEASED_TO_TECH',
    otpHash: null,
    otpPlainForOwner: null,
    otpInvalidated: true,
    otpAttempts: 1,
    rating: 5,
    ratingComment: 'Clean foam wash and zero mess. Preventive Pro log updated!',
    messages: [
      {
        senderId: homeownerPro._id,
        senderName: homeownerPro.name,
        senderRole: 'homeowner',
        text: 'Please use the side balcony tap for the AC outdoor unit wash.',
        createdAt: new Date(Date.now() - 86400000 * 3),
      },
      {
        senderId: applianceTech._id,
        senderName: applianceTech.name,
        senderRole: 'technician',
        text: 'Sure, jacket installed and pressure verified at 120 PSI.',
        createdAt: new Date(Date.now() - 86400000 * 3 + 600000),
      },
    ],
    timeline: [
      { label: 'Booking created & payment held in escrow', at: new Date(Date.now() - 86400000 * 3) },
      {
        label: 'AC & Appliance Repairer accepted job',
        at: new Date(Date.now() - 86400000 * 3 + 120000),
      },
      {
        label: 'Verified completion via 4-digit Secret Code',
        at: new Date(Date.now() - 86400000 * 3 + 3600000),
      },
    ],
  });

  return { usersCount: 7, servicesCount: createdServices.length, adminId: admin._id };
}

export function sanitizeMongoBooking(rawObj, viewerUser) {
  const obj = { ...rawObj };
  const ownerId = obj.homeownerId?._id ? obj.homeownerId._id.toString() : String(obj.homeownerId);
  const techId = obj.technicianId?._id
    ? obj.technicianId._id.toString()
    : obj.technicianId
    ? String(obj.technicianId)
    : null;
  const viewerId = viewerUser?._id ? viewerUser._id.toString() : '';
  const isOwner = Boolean(viewerId && viewerId === ownerId);
  const isAssignedTech = Boolean(viewerId && techId && viewerId === techId);
  const isActive = !['COMPLETED', 'CANCELLED'].includes(obj.status);
  const isLiveSharingStatus = ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'].includes(obj.status);

  delete obj.otpHash;
  if (!isOwner || !isActive || obj.otpInvalidated) {
    delete obj.otpPlainForOwner;
  }

  obj.bookingId = obj.bookingCode || String(obj._id || '');
  obj.department = obj.tradeRole;
  obj.serviceName = obj.isCustom ? obj.customTitle : obj.serviceId?.title || '';
  obj.price = obj.totalAmount;
  obj.technicianName = obj.technicianId?.name || obj.preferredTechnicianId?.name || null;
  if (obj.otpPlainForOwner) {
    obj.startOtp = obj.otpPlainForOwner;
  } else {
    delete obj.startOtp;
  }

  if (!isOwner && obj.homeownerId && typeof obj.homeownerId === 'object') {
    const cleanOwner = { ...obj.homeownerId };
    delete cleanOwner.location;
    obj.homeownerId = cleanOwner;
  }

  const canSeeLiveLocation =
    Boolean(obj.locationSharingActive) &&
    Boolean(obj.liveLocationConsent) &&
    isLiveSharingStatus &&
    (isOwner || isAssignedTech);

  const resolvedAddress = obj.englishAddress || obj.serviceLocation?.address || '';
  obj.englishAddress = resolvedAddress;

  if (!canSeeLiveLocation) {
    delete obj.userLiveLocation;
    if (!isOwner && !isAssignedTech && viewerUser?.role !== 'admin') {
      obj.serviceLocation = {
        address: resolvedAddress,
      };
    } else if (!isActive && isAssignedTech) {
      obj.serviceLocation = {
        address: resolvedAddress || 'Customer Address',
      };
    } else if (!obj.serviceLocation) {
      obj.serviceLocation = {
        address: resolvedAddress,
      };
    }
  } else if (!obj.serviceLocation) {
    obj.serviceLocation = { address: resolvedAddress };
  }

  return obj;
}

export async function formatMongoBooking(bookingId, viewerUser) {
  const doc = await Booking.findById(bookingId)
    .select('+otpPlainForOwner')
    .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
    .populate(
      'technicianId',
      'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location'
    )
    .populate('preferredTechnicianId', 'name tradeRole ratingAverage completedJobsCount addressLabel')
    .populate('serviceId');

  if (!doc) return null;
  return sanitizeMongoBooking(doc.toObject(), viewerUser);
}

export { User, ServiceCatalog, Booking };
