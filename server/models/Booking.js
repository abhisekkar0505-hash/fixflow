const mongoose = require('mongoose');

const addOnItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const chatMessageSchema = new mongoose.Schema(
  {
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderName: { type: String, required: true },
    senderRole: { type: String, required: true },
    text: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const bookingSchema = new mongoose.Schema(
  {
    homeownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    technicianId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    preferredTechnicianId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'ServiceCatalog', required: true },
    tradeRole: {
      type: String,
      enum: ['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CARPENTRY'],
      required: true,
    },
    serviceLocation: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      // Strict GeoJSON order: [longitude, latitude]
      coordinates: {
        type: [Number],
        required: true,
      },
      address: { type: String, required: true },
    },
    status: {
      type: String,
      enum: [
        'REQUESTED',
        'ASSIGNED',
        'ARRIVED',
        'IN_PROGRESS',
        'ADDON_PENDING',
        'OTP_DISPUTE_HOLD',
        'COMPLETED',
        'CANCELLED',
      ],
      default: 'REQUESTED',
    },
    scopeAcceptedByCustomer: { type: Boolean, default: true },
    basePrice: { type: Number, required: true },
    discountAmount: { type: Number, default: 0 },
    approvedAddOns: { type: [addOnItemSchema], default: [] },
    pendingAddOn: { type: addOnItemSchema, default: null },
    totalAmount: { type: Number, required: true },
    paymentStatus: {
      type: String,
      enum: ['HELD_IN_ESCROW', 'RELEASED_TO_TECH', 'DISPUTE_FROZEN'],
      default: 'HELD_IN_ESCROW',
    },
    otpHash: { type: String, required: true, select: false },
    otpPlainForOwner: { type: String, required: true, select: false },
    otpAttempts: { type: Number, default: 0 },
    beforePhotoUrl: { type: String, default: null },
    afterPhotoUrl: { type: String, default: null },
    beforePhotoMeta: {
      lat: Number,
      lng: Number,
      capturedAt: Date,
    },
    afterPhotoMeta: {
      lat: Number,
      lng: Number,
      capturedAt: Date,
    },
    scopeRefusalFlag: { type: Boolean, default: false },
    disputeReason: { type: String, default: '' },
    disputeResolvedNote: { type: String, default: '' },
    rating: { type: Number, min: 1, max: 5, default: null },
    ratingComment: { type: String, default: '' },
    ratingQuarantined: { type: Boolean, default: false },
    messages: { type: [chatMessageSchema], default: [] },
    timeline: [
      {
        label: String,
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

bookingSchema.index({ serviceLocation: '2dsphere' });

module.exports = mongoose.model('Booking', bookingSchema);
