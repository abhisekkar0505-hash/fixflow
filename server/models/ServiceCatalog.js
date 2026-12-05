const mongoose = require('mongoose');

const allowedAddOnSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const serviceCatalogSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    tradeRole: {
      type: String,
      enum: ['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CLEANING', 'CARPENTRY'],
      required: true,
    },
    fixedPrice: { type: Number, required: true, min: 0 },
    estimatedMins: { type: Number, required: true, min: 10 },
    description: { type: String, required: true, trim: true },
    imageTag: { type: String, default: 'service' },
    includedTasks: { type: [String], required: true },
    excludedTasks: { type: [String], required: true },
    allowedAddOns: { type: [allowedAddOnSchema], default: [] },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ServiceCatalog', serviceCatalogSchema);
