const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    phone: { type: String, required: true, trim: true },
    role: {
      type: String,
      enum: ['homeowner', 'technician', 'admin'],
      default: 'homeowner',
    },
    tradeRole: {
      type: String,
      enum: ['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CLEANING', 'CARPENTRY', 'NONE'],
      default: 'NONE',
    },
    isVerified: { type: Boolean, default: false },
    isOnline: { type: Boolean, default: true },
    ratingAverage: { type: Number, default: 4.8 },
    ratingCount: { type: Number, default: 0 },
    completedJobsCount: { type: Number, default: 0 },
    subscriptionPlan: {
      type: String,
      enum: ['none', 'preventive_pro'],
      default: 'none',
    },
    addressLabel: { type: String, default: 'Jaipur, Rajasthan' },
    kycDocumentNote: { type: String, default: '' },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      // Strict GeoJSON order: [longitude, latitude]
      coordinates: {
        type: [Number],
        default: [75.7873, 26.9124],
      },
    },
  },
  { timestamps: true }
);

userSchema.index({ location: '2dsphere' });

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model('User', userSchema);
