const express = require('express');
const ServiceCatalog = require('../models/ServiceCatalog');
const User = require('../models/User');

const router = express.Router();

const TRADE_RULES = [
  {
    tradeRole: 'PLUMBING',
    label: 'Plumber',
    tagline: 'Leaks, taps, flush tanks & drain traps',
    willDo: ['Fix leaking taps & mixer cartridges', 'Repair flush tanks & cistern valves', 'Unclog blocked kitchen/bath drains', 'Fix showers & angle stop valves'],
    willNotDo: ['Break concrete or masonry walls', 'Repair electric water heaters/geysers', 'Cut ceramic or vitrified tiles'],
  },
  {
    tradeRole: 'ELECTRICAL',
    label: 'Electrician',
    tagline: 'Switches, sockets, MCB fuses & fans',
    willDo: ['Fix modular switches & power plugs', 'Repair home DB fuse boxes & MCBs', 'Fix ceiling fans & regulators', 'Install & repair LED light fixtures'],
    willNotDo: ['Tamper with main street power meters', 'Chisel brick/concrete walls', 'Refill AC refrigerant gas'],
  },
  {
    tradeRole: 'APPLIANCE_HVAC',
    label: 'AC & Appliance Repairer',
    tagline: 'AC foam wash, gas refill, washer & RO',
    willDo: ['Foam-jet clean split & window ACs', 'Refill approved R32/R410A AC gas', 'Repair washing machines', 'Service & sanitize RO water purifiers'],
    willNotDo: ['Drill through thick structural concrete beams', 'Weld balcony iron frames or stands'],
  },
  {
    tradeRole: 'CARPENTRY',
    label: 'Carpenter',
    tagline: 'Door locks, hinges, drawers & curtains',
    willDo: ['Fix main door locks & mortise latches', 'Realign cabinet hydraulic hinges', 'Repair jammed drawer tracks', 'Mount curtain rods cleanly'],
    willNotDo: ['Build brand-new furniture from scratch', 'Cut, bevel, or install glass'],
  },
  {
    tradeRole: 'CLEANING',
    label: 'Deep Home Cleaning',
    tagline: 'Kitchen grease, bathroom descaling & sanitization',
    willDo: ['Degrease kitchen exhaust, tiles & countertops', 'Steam-sanitize bathroom fixtures & grout', 'Deep vacuum sofas, mattresses & balcony tracks'],
    willNotDo: ['Paint walls or polish wooden furniture', 'Handle biomedical or construction rubble waste'],
  },
];

// Configurable Extra Work Catalog (per trade) for "Additional Work" during booking
const EXTRA_WORK_CATALOG = {
  PLUMBING: [
    { name: 'Additional Tap / Angle Valve Repair', price: 150 },
    { name: 'Extra Sink / Floor Drain Trap Flush', price: 180 },
    { name: 'Jet Spray / Health Faucet Tightening', price: 120 },
  ],
  ELECTRICAL: [
    { name: 'Additional Switch / Plug Socket Fix', price: 120 },
    { name: 'Extra Ceiling LED / Bulb Holder Fix', price: 140 },
    { name: 'MCB / Earthing Continuity Check', price: 160 },
  ],
  APPLIANCE_HVAC: [
    { name: 'Outdoor Condenser Jet Rinse', price: 220 },
    { name: 'RO TDS Calibration & Tank Clean', price: 200 },
    { name: 'Drain Pipe Extension / De-Clogging', price: 180 },
  ],
  CARPENTRY: [
    { name: 'Extra Cabinet Hinge Adjustment', price: 150 },
    { name: 'Extra Drawer Track Lubrication & Alignment', price: 170 },
    { name: 'Door Stopper / Tower Bolt Tightening', price: 120 },
  ],
  CLEANING: [
    { name: 'Fridge Interior Antibacterial Scrub', price: 180 },
    { name: 'Balcony Glass & Railing Wash', price: 220 },
    { name: 'Ceiling Fan & Exhaust Blade Degreasing', price: 140 },
  ],
};

// GET /api/services
router.get('/', async (req, res) => {
  try {
    const filter = {};
    if (req.query.tradeRole && req.query.tradeRole !== 'ALL') {
      filter.tradeRole = req.query.tradeRole;
    }
    const rawServices = await ServiceCatalog.find(filter).sort({ tradeRole: 1, fixedPrice: 1 });
    const seen = new Set();
    const services = rawServices.filter((s) => {
      const k = `${s.tradeRole}::${s.title}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const workers = await User.find({ role: 'technician' })
      .select('name tradeRole ratingAverage completedJobsCount addressLabel isVerified isOnline')
      .sort({ isVerified: -1, ratingAverage: -1 });
    return res.json({ services, tradeRules: TRADE_RULES, extraWorkCatalog: EXTRA_WORK_CATALOG, workers });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load service catalog' });
  }
});

module.exports = router;
module.exports.TRADE_RULES = TRADE_RULES;
module.exports.EXTRA_WORK_CATALOG = EXTRA_WORK_CATALOG;
