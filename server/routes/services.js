const express = require('express');
const ServiceCatalog = require('../models/ServiceCatalog');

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
];

// GET /api/services
router.get('/', async (req, res) => {
  try {
    const filter = {};
    if (req.query.tradeRole && req.query.tradeRole !== 'ALL') {
      filter.tradeRole = req.query.tradeRole;
    }
    const services = await ServiceCatalog.find(filter).sort({ tradeRole: 1, fixedPrice: 1 });
    return res.json({ services, tradeRules: TRADE_RULES });
  } catch (err) {
    return res.status(500).json({ message: 'Failed to load service catalog' });
  }
});

module.exports = router;
