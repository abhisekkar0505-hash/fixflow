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
    rejectedByTechnicianIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: 'User',
      default: [],
    },
    serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'ServiceCatalog', default: null },
    tradeRole: {
      type: String,
      enum: ['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CLEANING', 'CARPENTRY'],
      required: true,
    },
    // Custom Problem fields
    isCustom: { type: Boolean, default: false },
    customTitle: { type: String, default: '', trim: true },
    customDescription: { type: String, default: '', trim: true },
    additionalInstructions: { type: String, default: '', trim: true },
    customPhotoUrls: { type: [String], default: [] },

    // Booking Location & Real-Time Live Location Sharing
    englishAddress: { type: String, default: '', trim: true },
    serviceLocation: {
      type: new mongoose.Schema(
        {
          type: {
            type: String,
            enum: ['Point'],
          },
          // Strict GeoJSON order: [longitude, latitude] (only populated when source is GPS)
          coordinates: {
            type: [Number],
            default: undefined,
          },
          address: { type: String, default: '' },
        },
        { _id: false }
      ),
      default: undefined,
    },
    userLiveLocation: {
      type: new mongoose.Schema(
        {
          type: {
            type: String,
            enum: ['Point'],
          },
          coordinates: {
            type: [Number],
            default: undefined,
          },
          updatedAt: { type: Date, default: null },
        },
        { _id: false }
      ),
      default: undefined,
    },
    liveLocationConsent: { type: Boolean, default: false },
    locationSharingActive: { type: Boolean, default: false },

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
    requestedExtraWork: { type: [addOnItemSchema], default: [] },
    extraWorkNote: { type: String, default: '', trim: true },
    extraWorkCharge: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    approvedAddOns: { type: [addOnItemSchema], default: [] },
    pendingAddOn: { type: addOnItemSchema, default: null },
    totalAmount: { type: Number, required: true },
    paymentStatus: {
      type: String,
      enum: [
        'HELD_IN_ESCROW',
        'RELEASED_TO_TECH',
        'PAID_ONLINE_QR',
        'PAID_CASH',
        'DISPUTE_FROZEN',
        'REFUNDED',
      ],
      default: 'HELD_IN_ESCROW',
    },
    paymentMethod: {
      type: String,
      enum: ['PENDING', 'ONLINE_QR', 'CASH'],
      default: 'PENDING',
    },
    otpHash: { type: String, default: null, select: false },
    otpPlainForOwner: { type: String, default: null, select: false },
    otpVerified: { type: Boolean, default: false },
    otpVerifiedAt: { type: Date, default: null },
    otpInvalidated: { type: Boolean, default: false },
    otpAttempts: { type: Number, default: 0 },
    otpLastAttemptAt: { type: Date, default: null },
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
    completedAt: { type: Date, default: null },
    bookingCode: { type: String, default: '' },
    issueDescription: { type: String, default: '', trim: true },
    preferredSlot: { type: String, default: '', trim: true },
    customerPhone: { type: String, default: '', trim: true },
    locationSource: { type: String, enum: ['gps', 'manual', 'unknown'], default: 'unknown' },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, default: '', trim: true },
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
