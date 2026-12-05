const Booking = require('../models/Booking');

/**
 * Loads a booking with populated references and returns a safe object.
 * otpPlainForOwner is ONLY attached if viewerId matches homeownerId.
 */
async function formatBookingForViewer(bookingId, viewerUser) {
  const doc = await Booking.findById(bookingId)
    .select('+otpPlainForOwner')
    .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
    .populate('technicianId', 'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location')
    .populate('preferredTechnicianId', 'name tradeRole ratingAverage completedJobsCount addressLabel')
    .populate('serviceId');

  if (!doc) return null;
  const obj = doc.toObject();
  const ownerId = obj.homeownerId?._id ? obj.homeownerId._id.toString() : String(obj.homeownerId);
  const viewerId = viewerUser?._id ? viewerUser._id.toString() : '';

  delete obj.otpHash;
  if (viewerId !== ownerId) {
    delete obj.otpPlainForOwner;
  }
  return obj;
}

/**
 * Emits booking_updated to homeowner, assigned technician (if any), and admin room.
 * Sends owner-scoped payload (with OTP) exclusively to homeowner room, and redacted payload to others.
 */
async function emitBookingUpdate(io, bookingId) {
  if (!io) return;
  const doc = await Booking.findById(bookingId)
    .select('+otpPlainForOwner')
    .populate('homeownerId', 'name email phone subscriptionPlan addressLabel location')
    .populate('technicianId', 'name email phone tradeRole ratingAverage completedJobsCount isOnline isVerified location')
    .populate('preferredTechnicianId', 'name tradeRole ratingAverage completedJobsCount addressLabel')
    .populate('serviceId');

  if (!doc) return;
  const ownerPayload = doc.toObject();
  delete ownerPayload.otpHash;

  const publicPayload = { ...ownerPayload };
  delete publicPayload.otpPlainForOwner;

  const ownerId = ownerPayload.homeownerId?._id
    ? ownerPayload.homeownerId._id.toString()
    : String(ownerPayload.homeownerId);

  io.to(`user_${ownerId}`).emit('booking_updated', ownerPayload);

  if (ownerPayload.technicianId?._id) {
    io.to(`user_${ownerPayload.technicianId._id.toString()}`).emit('booking_updated', publicPayload);
  }
  io.to('role_admin').emit('booking_updated', publicPayload);
}

module.exports = { formatBookingForViewer, emitBookingUpdate };
