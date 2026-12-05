const Booking = require('../models/Booking');

/**
 * Redacts private fields (OTP, live location) based on strict viewer role & assignment.
 * - otpPlainForOwner is ONLY returned to the owning homeowner AND only while the booking is active (not invalidated/completed/cancelled).
 * - userLiveLocation is ONLY returned to the owning homeowner or the currently assigned technician while locationSharingActive is true.
 */
function sanitizeBookingObject(rawObj, viewerUser) {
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

  // Strip homeowner's raw user profile coordinates for non-owners; share booking live location ONLY with assigned tech while active & explicitly consented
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

async function formatBookingForViewer(bookingId, viewerUser) {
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
  return sanitizeBookingObject(doc.toObject(), viewerUser);
}

async function emitBookingUpdate(io, bookingId) {
  if (!io) return;
  const doc = await Booking.findById(bookingId)
    .select('+otpPlainForOwner')
    .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
    .populate(
      'technicianId',
      'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location'
    )
    .populate('preferredTechnicianId', 'name tradeRole ratingAverage completedJobsCount addressLabel')
    .populate('serviceId');

  if (!doc) return;
  const raw = doc.toObject();
  const ownerId = raw.homeownerId?._id ? raw.homeownerId._id.toString() : String(raw.homeownerId);
  const techId = raw.technicianId?._id ? raw.technicianId._id.toString() : null;

  const ownerPayload = sanitizeBookingObject(raw, { _id: ownerId, role: 'homeowner' });
  io.to(`user_${ownerId}`).emit('booking_updated', ownerPayload);

  if (techId) {
    const techPayload = sanitizeBookingObject(raw, { _id: techId, role: 'technician' });
    io.to(`user_${techId}`).emit('booking_updated', techPayload);
  }

  const adminPayload = sanitizeBookingObject(raw, { _id: 'admin', role: 'admin' });
  io.to('role_admin').emit('booking_updated', adminPayload);
}

module.exports = { sanitizeBookingObject, formatBookingForViewer, emitBookingUpdate };
