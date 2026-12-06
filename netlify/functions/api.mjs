import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { getStore } from '@netlify/blobs';
import { ensureMongoConnected } from '../lib/mongoAdapter.mjs';
import { handleMongoRoute } from '../lib/mongoHandlers.mjs';

const STATE_STORE = 'fixflow-state';
const UPLOADS_STORE = 'fixflow-uploads';
const STATE_KEY = 'db-v1';

const JWT_SECRET =
  (typeof Netlify !== 'undefined' && Netlify.env?.get('JWT_SECRET')) ||
  process.env.JWT_SECRET ||
  'fixflow_jaipur_super_secret_key_2026';

const MAX_ARRIVAL_METERS = 150;
const CUSTOM_VISIT_BASE_FEE = 199;
const ASSIGNED_SHARING_STATUSES = ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'];
const OTP_ATTEMPT_COOLDOWN_MS = 2500;

function generateUniqueBlobOtp(db) {
  const activeOtps = new Set(
    (db?.bookings || [])
      .filter((b) => !['COMPLETED', 'CANCELLED'].includes(b.status) && !b.otpInvalidated)
      .map((b) => b.otpPlainForOwner)
      .filter(Boolean)
  );
  for (let i = 0; i < 40; i++) {
    const candidate = String(crypto.randomInt(1000, 10000));
    if (!activeOtps.has(candidate)) return candidate;
  }
  return String(crypto.randomInt(1000, 10000));
}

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

function resolveExtraWorkItems(tradeRole, rawItems) {
  const catalog = EXTRA_WORK_CATALOG[tradeRole] || [];
  if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
  const chosenNames = new Set(rawItems.map((i) => (typeof i === 'string' ? i : i?.name)));
  return catalog.filter((item) => chosenNames.has(item.name));
}

const TRADE_RULES = [
  {
    tradeRole: 'PLUMBING',
    label: 'Plumber',
    tagline: 'Leaks, taps, flush tanks & drain traps',
    willDo: [
      'Fix leaking taps & mixer cartridges',
      'Repair flush tanks & cistern valves',
      'Unclog blocked kitchen/bath drains',
      'Fix showers & angle stop valves',
    ],
    willNotDo: [
      'Break concrete or masonry walls',
      'Repair electric water heaters/geysers',
      'Cut ceramic or vitrified tiles',
    ],
  },
  {
    tradeRole: 'ELECTRICAL',
    label: 'Electrician',
    tagline: 'Switches, sockets, MCB fuses & fans',
    willDo: [
      'Fix modular switches & power plugs',
      'Repair home DB fuse boxes & MCBs',
      'Fix ceiling fans & regulators',
      'Install & repair LED light fixtures',
    ],
    willNotDo: [
      'Tamper with main street power meters',
      'Chisel brick/concrete walls',
      'Refill AC refrigerant gas',
    ],
  },
  {
    tradeRole: 'APPLIANCE_HVAC',
    label: 'AC & Appliance Repairer',
    tagline: 'AC foam wash, gas refill, washer & RO',
    willDo: [
      'Foam-jet clean split & window ACs',
      'Refill approved R32/R410A AC gas',
      'Repair washing machines',
      'Service & sanitize RO water purifiers',
    ],
    willNotDo: [
      'Drill through thick structural concrete beams',
      'Weld balcony iron frames or stands',
    ],
  },
  {
    tradeRole: 'CARPENTRY',
    label: 'Carpenter',
    tagline: 'Door locks, hinges, drawers & curtains',
    willDo: [
      'Fix main door locks & mortise latches',
      'Realign cabinet hydraulic hinges',
      'Repair jammed drawer tracks',
      'Mount curtain rods cleanly',
    ],
    willNotDo: [
      'Build brand-new furniture from scratch',
      'Cut, bevel, or install glass',
    ],
  },
  {
    tradeRole: 'CLEANING',
    label: 'Deep Home Cleaning',
    tagline: 'Kitchen grease, bathroom descaling & sanitization',
    willDo: [
      'Degrease kitchen exhaust, tiles & countertops',
      'Steam-sanitize bathroom fixtures & grout',
      'Deep vacuum sofas, mattresses & balcony tracks',
    ],
    willNotDo: [
      'Paint walls or polish wooden furniture',
      'Handle biomedical or construction rubble waste',
    ],
  },
];

const SERVICES_TEMPLATE = [
  {
    title: 'Leaking Tap & Mixer Cartridge Fix',
    tradeRole: 'PLUMBING',
    fixedPrice: 349,
    estimatedMins: 45,
    imageTag: 'plumbing-tap',
    description:
      'Precision repair of dripping kitchen/bathroom taps, spindle cartridges, and shower diverter valves with zero hidden call-out fees.',
    includedTasks: [
      'Inspect and fix up to 2 leaking taps or angle valves',
      'Replace worn rubber washer or ceramic spindle',
      'Reseal Teflon threading and test water pressure',
      'Clean work area after leak verification',
    ],
    excludedTasks: [
      'Will NOT break concrete or masonry walls',
      'Will NOT repair or open electric water heaters/geysers',
      'Will NOT cut bathroom ceramic or vitrified tiles',
      'Will NOT re-pipe entire concealed bathroom lines',
    ],
    allowedAddOns: [
      { name: 'Brass Ceramic Spindle Cartridge', price: 240 },
      { name: 'Heavy-Duty Angle Stop Valve', price: 320 },
      { name: 'PTFE Teflon & Washer Kit', price: 80 },
    ],
  },
  {
    title: 'Flush Tank & Blocked Drain Unclog',
    tradeRole: 'PLUMBING',
    fixedPrice: 499,
    estimatedMins: 60,
    imageTag: 'plumbing-drain',
    description:
      'Stop continuous toilet cistern overflow, faulty flush siphons, and slow kitchen/bathroom sink traps cleanly.',
    includedTasks: [
      'Diagnose and calibrate toilet flush tank float & siphon',
      'Unclog 1 kitchen sink trap or bathroom floor drain',
      'Tighten inlet flexible hose & check for seepage',
      'Flow-test drainage for 5 minutes before sign-off',
    ],
    excludedTasks: [
      'Will NOT break concrete floor slabs or wall tiles',
      'Will NOT repair electric geysers or booster motors',
      'Will NOT excavate underground society sewer lines',
      'Will NOT install brand-new sanitaryware basins',
    ],
    allowedAddOns: [
      { name: 'Dual-Flush Cistern Siphon Valve', price: 450 },
      { name: 'PVC Bottle Trap & Coupling', price: 290 },
      { name: 'Braided SS Inlet Hose (1.5m)', price: 220 },
    ],
  },
  {
    title: 'Switchboard, Plug Socket & MCB Repair',
    tradeRole: 'ELECTRICAL',
    fixedPrice: 299,
    estimatedMins: 40,
    imageTag: 'electrical-switch',
    description:
      'Safe replacement of burnt modular switches, loose 6A/16A power sockets, and tripping distribution-box MCB breakers.',
    includedTasks: [
      'Replace up to 3 faulty modular switches or 1 power socket',
      'Inspect & tighten loose phase/neutral wiring in 1 board',
      'Test earth leakage and socket polarity with multimeter',
      'Replace 1 tripping single-pole MCB inside home DB box',
    ],
    excludedTasks: [
      'Will NOT tamper with main street DISCOM power meters',
      'Will NOT chisel brick or concrete walls for new conduits',
      'Will NOT refill AC gas or service split AC compressors',
      'Will NOT perform high-tension 3-phase transformer work',
    ],
    allowedAddOns: [
      { name: '16A Heavy Power Socket (ISI)', price: 210 },
      { name: '6A Modular Switch (Pack of 2)', price: 150 },
      { name: 'C-Curve 16A/32A MCB Breaker', price: 340 },
    ],
  },
  {
    title: 'Ceiling Fan, Regulator & LED Light Fix',
    tradeRole: 'ELECTRICAL',
    fixedPrice: 399,
    estimatedMins: 45,
    imageTag: 'electrical-fan',
    description:
      'Fix wobbling or slow ceiling fans, humming step regulators, and flickering ceiling LED battens or chandeliers.',
    includedTasks: [
      'Replace faulty fan capacitor or step regulator',
      'Balance blades & tighten downrod safety pin for 1 fan',
      'Install or fix up to 2 LED tube lights or ceiling fixtures',
      'Verify safe earthing & insulation at ceiling rose',
    ],
    excludedTasks: [
      'Will NOT tamper with main street electricity meters',
      'Will NOT chisel walls or ceiling POP for new points',
      'Will NOT refill AC gas or repair inverter PCBs',
      'Will NOT paint or patch ceiling plaster',
    ],
    allowedAddOns: [
      { name: '2.5 uF Fan Capacitor (Original)', price: 90 },
      { name: '5-Step Electronic Fan Regulator', price: 260 },
      { name: '20W LED Batten Connector & Driver', price: 310 },
    ],
  },
  {
    title: 'Split AC Foam-Jet Clean & Gas Pressure Check',
    tradeRole: 'APPLIANCE_HVAC',
    fixedPrice: 699,
    estimatedMins: 75,
    imageTag: 'hvac-ac',
    description:
      'Mess-free jacket wash for indoor & outdoor AC coils, drain pipe flush, and digital manifold refrigerant pressure test.',
    includedTasks: [
      'Foam-jet cleaning of indoor evaporator & blower fins',
      'High-pressure outdoor condenser coil wash with waterproof jacket',
      'Unclog condensate drain pipe to stop indoor water dripping',
      'Digital pressure check for R32/R410A refrigerant levels',
    ],
    excludedTasks: [
      'Will NOT drill through thick structural concrete beams',
      'Will NOT weld balcony iron frames or outdoor cages',
      'Will NOT replace house main electrical MCB wiring',
      'Will NOT include unapproved cash gas top-ups (use rate card)',
    ],
    allowedAddOns: [
      { name: 'R32/R410A Eco Refrigerant Top-Up (per 500g)', price: 1250 },
      { name: 'Outdoor Compressor Run Capacitor', price: 480 },
      { name: 'Insulated Drain Extension Pipe (3m)', price: 260 },
    ],
  },
  {
    title: 'Washing Machine & RO Water Purifier Service',
    tradeRole: 'APPLIANCE_HVAC',
    fixedPrice: 549,
    estimatedMins: 60,
    imageTag: 'hvac-appliance',
    description:
      'Troubleshoot washing machine spin/drain issues or restore crisp RO TDS levels with full filter sanitization.',
    includedTasks: [
      'Inspect washing machine inlet solenoid, drain pump & drum belt',
      'Descaling & sanitization of RO sediment/carbon housing',
      'Measure raw vs purified TDS and pump pressure',
      'Run full leak & vibration check cycle before sign-off',
    ],
    excludedTasks: [
      'Will NOT drill through thick concrete beams for plumbing',
      'Will NOT weld metal stands or balcony railings',
      'Will NOT break kitchen granite slabs',
      'Will NOT carry away appliances without digital receipt',
    ],
    allowedAddOns: [
      { name: 'RO Sediment + Pre-Carbon Filter Set', price: 650 },
      { name: 'Washing Machine Drain Hose & Valve', price: 390 },
      { name: 'RO 75 GPD Membrane Cartridge', price: 950 },
    ],
  },
  {
    title: 'Door Lock Alignment & Cabinet Hinge Repair',
    tradeRole: 'CARPENTRY',
    fixedPrice: 399,
    estimatedMins: 45,
    imageTag: 'carpentry-lock',
    description:
      'Fix jammed main-door mortise locks, sagging kitchen cabinet shutters, and misaligned wooden latches cleanly.',
    includedTasks: [
      'Repair or align 1 main door mortise/cylindrical lock',
      'Re-seat or tighten up to 4 hydraulic cabinet hinges',
      'Plane minor wooden door scraping edges',
      'Lubricate latches and verify smooth key turn',
    ],
    excludedTasks: [
      'Will NOT build brand-new furniture or wardrobes from scratch',
      'Will NOT cut, bevel, or install glass panes/mirrors',
      'Will NOT polish or spray-paint entire room doors',
      'Will NOT weld steel security gates',
    ],
    allowedAddOns: [
      { name: 'Soft-Close Hydraulic Hinge Pair', price: 320 },
      { name: 'Brass Mortise Latch Cylinder', price: 580 },
      { name: 'Heavy Stainless Tower Bolt', price: 190 },
    ],
  },
  {
    title: 'Drawer Channel Fix & Curtain Rod Mounting',
    tradeRole: 'CARPENTRY',
    fixedPrice: 449,
    estimatedMins: 50,
    imageTag: 'carpentry-curtain',
    description:
      'Fix stuck wardrobe telescopic drawer channels and laser-level mount up to 2 curtain rods with heavy wall anchors.',
    includedTasks: [
      'Align or replace telescopic channels for up to 2 drawers',
      'Level-drill & mount up to 2 curtain rod bracket sets',
      'Secure loose wardrobe handles & magnetic catches',
      'Vacuum wood dust from drawer tracks after completion',
    ],
    excludedTasks: [
      'Will NOT build brand-new modular cabinets from scratch',
      'Will NOT cut glass shelves or window panes',
      'Will NOT drill into concealed live electrical conduits',
      'Will NOT haul away old wooden furniture',
    ],
    allowedAddOns: [
      { name: '18-Inch Heavy Telescopic Channel Pair', price: 420 },
      { name: 'Curtain Bracket & Fischer Anchor Kit', price: 180 },
      { name: 'Stainless Wardrobe Handle Set (2 pcs)', price: 240 },
    ],
  },
  {
    title: 'Kitchen Grease & Chimney Deep Clean',
    tradeRole: 'CLEANING',
    fixedPrice: 599,
    estimatedMins: 75,
    imageTag: 'cleaning-kitchen',
    description:
      'Commercial food-safe degreaser scrub for kitchen backsplash tiles, gas hob, chimney baffle filters, and sink granite.',
    includedTasks: [
      'Soak & degrease removable chimney baffle filters & hood exterior',
      'Scrub oil-stained backsplash tiles, loft ledges & exhaust fan',
      'Sanitize sink basin, granite counter & cabinet fronts',
      'Dry wipe stainless steel surfaces streak-free',
    ],
    excludedTasks: [
      'Will NOT dismantle concealed electric chimney PCB wiring',
      'Will NOT repaint walls or polish raw wood shutters',
      'Will NOT haul away heavy construction debris',
    ],
    allowedAddOns: [
      { name: 'Microwave & Oven Interior Steam Clean', price: 220 },
      { name: 'Fridge Interior Antibacterial Scrub', price: 180 },
      { name: 'Utility Balcony Floor Pressure Wash', price: 260 },
    ],
  },
  {
    title: 'Bathroom Descaling & Deep Sanitization',
    tradeRole: 'CLEANING',
    fixedPrice: 499,
    estimatedMins: 60,
    imageTag: 'cleaning-bath',
    description:
      'Remove stubborn hard-water lime scale from glass partitions, chrome mixers, wall tiles, WC bowl, and exhaust louvers.',
    includedTasks: [
      'Descale hard-water stains from tiles, taps & showerheads',
      'Acid-free grouting scrub & mirror/glass partition polish',
      'High-temp steam sanitization of WC commode & washbasin',
      'Deodorize & rinse floor traps cleanly',
    ],
    excludedTasks: [
      'Will NOT re-grout cracked floor tiles or waterproof walls',
      'Will NOT clear deep main-line sewer blockages',
      'Will NOT service electric geyser heating elements',
    ],
    allowedAddOns: [
      { name: 'Additional Bathroom Full Deep Clean', price: 399 },
      { name: 'Hard-Water Showerhead Lime Treatment', price: 150 },
      { name: 'Mirror & Glass Coating Polish', price: 180 },
    ],
  },
];

function newId() {
  return crypto.randomBytes(12).toString('hex');
}

function haversineDistanceMeters(coordsA, coordsB) {
  if (!Array.isArray(coordsA) || !Array.isArray(coordsB) || coordsA.length < 2 || coordsB.length < 2) {
    return Infinity;
  }
  const [lng1, lat1] = coordsA;
  const [lng2, lat2] = coordsB;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function buildSeedState() {
  const passwordHash = await bcrypt.hash('password123', 8);
  const now = new Date().toISOString();

  const admin = {
    _id: newId(),
    name: 'Manager',
    email: 'admin@fixflow.in',
    password: passwordHash,
    phone: '+91 98290 00001',
    role: 'admin',
    tradeRole: 'NONE',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.8,
    ratingCount: 0,
    completedJobsCount: 0,
    subscriptionPlan: 'none',
    addressLabel: 'FixFlow Ops HQ, C-Scheme, Jaipur',
    kycDocumentNote: '',
    location: { type: 'Point', coordinates: [75.7873, 26.9124] },
    createdAt: now,
  };

  const homeownerPro = {
    _id: newId(),
    name: 'Homeowner (Pro)',
    email: 'homeowner@fixflow.in',
    password: passwordHash,
    phone: '+91 98290 22001',
    role: 'homeowner',
    tradeRole: 'NONE',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.8,
    ratingCount: 0,
    completedJobsCount: 0,
    subscriptionPlan: 'preventive_pro',
    addressLabel: 'B-42, Malviya Nagar, Jaipur',
    kycDocumentNote: '',
    location: { type: 'Point', coordinates: [75.824, 26.8549] },
    createdAt: now,
  };

  const homeownerStd = {
    _id: newId(),
    name: 'Homeowner (Standard)',
    email: 'homeowner2@fixflow.in',
    password: passwordHash,
    phone: '+91 98290 22002',
    role: 'homeowner',
    tradeRole: 'NONE',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.8,
    ratingCount: 0,
    completedJobsCount: 0,
    subscriptionPlan: 'none',
    addressLabel: '18, Vaishali Nagar, Jaipur',
    kycDocumentNote: '',
    location: { type: 'Point', coordinates: [75.7441, 26.9114] },
    createdAt: now,
  };

  const plumber = {
    _id: newId(),
    name: 'Plumber',
    email: 'plumber@fixflow.in',
    password: passwordHash,
    phone: '+91 98290 11001',
    role: 'technician',
    tradeRole: 'PLUMBING',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.9,
    ratingCount: 42,
    completedJobsCount: 42,
    subscriptionPlan: 'none',
    addressLabel: 'JLN Marg Sector 4, Jaipur',
    kycDocumentNote: 'Verified Plumber License #JPR-PL-892',
    location: { type: 'Point', coordinates: [75.812, 26.868] },
    createdAt: now,
  };

  const electrician = {
    _id: newId(),
    name: 'Electrician',
    email: 'electrician@fixflow.in',
    password: passwordHash,
    phone: '+91 98290 11002',
    role: 'technician',
    tradeRole: 'ELECTRICAL',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.8,
    ratingCount: 37,
    completedJobsCount: 37,
    subscriptionPlan: 'none',
    addressLabel: 'Tonk Road, Bapu Nagar, Jaipur',
    kycDocumentNote: 'Verified Wireman Permit #RJ-EL-514',
    location: { type: 'Point', coordinates: [75.798, 26.885] },
    createdAt: now,
  };

  const applianceTech = {
    _id: newId(),
    name: 'AC & Appliance Repairer',
    email: 'appliance@fixflow.in',
    password: passwordHash,
    phone: '+91 98290 11003',
    role: 'technician',
    tradeRole: 'APPLIANCE_HVAC',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.9,
    ratingCount: 29,
    completedJobsCount: 29,
    subscriptionPlan: 'none',
    addressLabel: 'MI Road, Panch Batti, Jaipur',
    kycDocumentNote: 'Certified HVAC Tech #HV-2209',
    location: { type: 'Point', coordinates: [75.775, 26.905] },
    createdAt: now,
  };

  const cleaningTech = {
    _id: newId(),
    name: 'Deep Cleaning Specialist',
    email: 'cleaning@fixflow.in',
    password: passwordHash,
    phone: '+91 98290 11005',
    role: 'technician',
    tradeRole: 'CLEANING',
    isVerified: true,
    isOnline: true,
    ratingAverage: 4.9,
    ratingCount: 31,
    completedJobsCount: 31,
    subscriptionPlan: 'none',
    addressLabel: 'C-Scheme, Ashok Marg, Jaipur',
    kycDocumentNote: 'Verified Hygiene & Steam Clean Crew #RJ-CL-308',
    location: { type: 'Point', coordinates: [75.7873, 26.9124] },
    createdAt: now,
  };

  const carpenter = {
    _id: newId(),
    name: 'Carpenter',
    email: 'carpenter@fixflow.in',
    password: passwordHash,
    phone: '+91 98290 11004',
    role: 'technician',
    tradeRole: 'CARPENTRY',
    isVerified: false,
    isOnline: true,
    ratingAverage: 4.8,
    ratingCount: 0,
    completedJobsCount: 0,
    subscriptionPlan: 'none',
    addressLabel: 'Sodala Metro Pillar 92, Jaipur',
    kycDocumentNote: 'Aadhaar + Jaipur Woodcraft Guild ID #RJ-4418',
    location: { type: 'Point', coordinates: [75.7873, 26.9124] },
    createdAt: now,
  };

  const services = SERVICES_TEMPLATE.map((s) => ({ ...s, _id: newId() }));
  const acService = services.find((s) => s.tradeRole === 'APPLIANCE_HVAC');
  const basePrice = acService.fixedPrice;
  const discountAmount = Math.round(basePrice * 0.15);
  const totalAmount = basePrice - discountAmount;
  const threeDaysAgo = new Date(Date.now() - 86400000 * 3);

  const sampleBooking = {
    _id: newId(),
    homeownerId: homeownerPro._id,
    technicianId: applianceTech._id,
    rejectedByTechnicianIds: [],
    serviceId: acService._id,
    tradeRole: acService.tradeRole,
    isCustom: false,
    customTitle: '',
    customDescription: '',
    additionalInstructions: '',
    customPhotoUrls: [],
    serviceLocation: {
      type: 'Point',
      coordinates: homeownerPro.location.coordinates,
      address: homeownerPro.addressLabel,
    },
    userLiveLocation: null,
    locationSharingActive: false,
    status: 'COMPLETED',
    scopeAcceptedByCustomer: true,
    basePrice,
    requestedExtraWork: [],
    extraWorkNote: '',
    extraWorkCharge: 0,
    discountAmount,
    approvedAddOns: [],
    pendingAddOn: null,
    totalAmount,
    paymentStatus: 'RELEASED_TO_TECH',
    otpHash: null,
    otpPlainForOwner: null,
    otpInvalidated: true,
    otpAttempts: 1,
    completedAt: new Date(threeDaysAgo.getTime() + 3600000).toISOString(),
    beforePhotoUrl: null,
    afterPhotoUrl: null,
    scopeRefusalFlag: false,
    disputeReason: '',
    disputeResolvedNote: '',
    rating: 5,
    ratingComment: 'Clean foam wash and zero mess. Preventive Pro log updated!',
    ratingQuarantined: false,
    messages: [
      {
        _id: newId(),
        senderId: homeownerPro._id,
        senderName: homeownerPro.name,
        senderRole: 'homeowner',
        text: 'Please use the side balcony tap for the AC outdoor unit wash.',
        createdAt: threeDaysAgo.toISOString(),
      },
      {
        _id: newId(),
        senderId: applianceTech._id,
        senderName: applianceTech.name,
        senderRole: 'technician',
        text: 'Sure, jacket installed and pressure verified at 120 PSI.',
        createdAt: new Date(threeDaysAgo.getTime() + 600000).toISOString(),
      },
    ],
    timeline: [
      { label: 'Booking created & payment held in escrow', at: threeDaysAgo.toISOString() },
      {
        label: 'AC & Appliance Repairer accepted job',
        at: new Date(threeDaysAgo.getTime() + 120000).toISOString(),
      },
      {
        label: 'Verified completion via 4-digit Secret Code',
        at: new Date(threeDaysAgo.getTime() + 3600000).toISOString(),
      },
    ],
    createdAt: threeDaysAgo.toISOString(),
  };

  return {
    users: [admin, homeownerPro, homeownerStd, plumber, electrician, applianceTech, cleaningTech, carpenter],
    services,
    bookings: [sampleBooking],
  };
}

async function getDb() {
  const store = getStore({ name: STATE_STORE, consistency: 'strong' });
  const existing = await store.getWithMetadata(STATE_KEY, { type: 'json', consistency: 'strong' });
  if (existing && existing.data) {
    return { store, db: existing.data, etag: existing.etag };
  }
  const seeded = await buildSeedState();
  await store.setJSON(STATE_KEY, seeded, { onlyIfNew: true });
  const fresh = await store.getWithMetadata(STATE_KEY, { type: 'json', consistency: 'strong' });
  return { store, db: fresh.data, etag: fresh.etag };
}

async function mutateDb(mutator) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { store, db, etag } = await getDb();
    const result = await mutator(db);
    if (result && result.abort) {
      return result;
    }
    const writeRes = await store.setJSON(STATE_KEY, db, { onlyIfMatch: etag });
    if (!writeRes || writeRes.modified) {
      return result;
    }
  }
  throw new Error('Concurrent update conflict, please retry.');
}

function sanitizeUser(u) {
  if (!u) return null;
  const { password, ...rest } = u;
  return rest;
}

function signToken(user) {
  return jwt.sign({ id: user._id, role: user.role, email: user.email }, JWT_SECRET, {
    expiresIn: '7d',
  });
}

function getAuthUser(req, db) {
  const auth = req.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    return db.users.find((u) => u._id === decoded.id) || null;
  } catch {
    return null;
  }
}

const ACTIVE_LIVE_LOCATION_STATUSES = [
  'REQUESTED',
  'ASSIGNED',
  'ARRIVED',
  'IN_PROGRESS',
  'ADDON_PENDING',
];

function populateBooking(booking, db, viewerUser) {
  const homeowner = db.users.find((u) => u._id === booking.homeownerId);
  const technician = booking.technicianId
    ? db.users.find((u) => u._id === booking.technicianId)
    : null;
  const preferredTech = booking.preferredTechnicianId
    ? db.users.find((u) => u._id === booking.preferredTechnicianId)
    : null;
  const service = booking.serviceId ? db.services.find((s) => s._id === booking.serviceId) || null : null;

  const viewerId = viewerUser?._id || '';
  const isOwner = Boolean(viewerUser && viewerUser.role === 'homeowner' && viewerId === booking.homeownerId);
  const isAssignedTech = Boolean(viewerUser && viewerUser.role === 'technician' && viewerId === booking.technicianId);
  const isAdmin = Boolean(viewerUser && viewerUser.role === 'admin');
  const isActive = ACTIVE_LIVE_LOCATION_STATUSES.includes(booking.status);
  const isLiveSharingStatus = ASSIGNED_SHARING_STATUSES.includes(booking.status);

  const canSeeLiveLocation =
    Boolean(booking.locationSharingActive) &&
    Boolean(booking.liveLocationConsent) &&
    isLiveSharingStatus &&
    (isOwner || isAssignedTech);

  const out = {
    ...booking,
    homeownerId: homeowner
      ? {
          _id: homeowner._id,
          name: homeowner.name,
          email: homeowner.email,
          phone: homeowner.phone,
          subscriptionPlan: homeowner.subscriptionPlan,
          addressLabel: homeowner.addressLabel,
          ...(isOwner ? { location: homeowner.location } : {}),
        }
      : null,
    technicianId: technician
      ? {
          _id: technician._id,
          name: technician.name,
          email: technician.email,
          phone: technician.phone,
          tradeRole: technician.tradeRole,
          ratingAverage: technician.ratingAverage,
          completedJobsCount: technician.completedJobsCount,
          isOnline: technician.isOnline,
          isVerified: technician.isVerified,
          location: technician.location,
        }
      : null,
    preferredTechnicianId: preferredTech
      ? {
          _id: preferredTech._id,
          name: preferredTech.name,
          tradeRole: preferredTech.tradeRole,
          ratingAverage: preferredTech.ratingAverage,
          completedJobsCount: preferredTech.completedJobsCount,
          addressLabel: preferredTech.addressLabel,
        }
      : null,
    serviceId: service,
  };

  delete out.otpHash;
  if (!isOwner || booking.otpInvalidated || !isActive) {
    delete out.otpPlainForOwner;
  }

  out.bookingId = out.bookingCode || String(out._id || '');
  out.department = out.tradeRole;
  out.serviceName = out.isCustom ? out.customTitle : service?.title || '';
  out.price = out.totalAmount;
  out.technicianName = technician?.name || preferredTech?.name || null;
  if (out.otpPlainForOwner) {
    out.startOtp = out.otpPlainForOwner;
  } else {
    delete out.startOtp;
  }

  if (!canSeeLiveLocation) {
    out.userLiveLocation = null;
    if (!isOwner && !isAssignedTech && !isAdmin && out.serviceLocation) {
      out.serviceLocation = {
        type: 'Point',
        address: out.serviceLocation.address || 'Nearby Area',
      };
    } else if (!isActive && out.serviceLocation && isAssignedTech) {
      out.serviceLocation = {
        type: 'Point',
        address: out.serviceLocation.address || 'Customer Address',
      };
    }
  }
  return out;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', ...CORS_HEADERS },
  });
}

async function saveUploadFile(file) {
  if (!file || typeof file.arrayBuffer !== 'function') {
    throw new Error('Please upload an image file.');
  }
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Only image files (JPG, PNG, WEBP) are allowed.');
  }
  const ext = (file.name && file.name.includes('.') ? file.name.split('.').pop() : 'jpg').toLowerCase();
  const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext) ? ext : 'jpg';
  const filename = `fixflow-${Date.now()}-${Math.round(Math.random() * 1e6)}.${safeExt}`;
  const uploads = getStore({ name: UPLOADS_STORE, consistency: 'strong' });
  await uploads.set(filename, await file.arrayBuffer(), {
    metadata: { contentType: file.type || 'image/jpeg' },
  });
  return `/uploads/${filename}`;
}

export default async (req) => {
  try {
    const url = new URL(req.url);
    const pathname = url.pathname;
    const method = req.method.toUpperCase();

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // Serve uploaded Before/After photos from Netlify Blobs
    if (method === 'GET' && pathname.startsWith('/uploads/')) {
      const key = pathname.slice('/uploads/'.length);
      const uploads = getStore({ name: UPLOADS_STORE, consistency: 'strong' });
      const entry = await uploads.getWithMetadata(key, { type: 'arrayBuffer', consistency: 'strong' });
      if (!entry) return new Response('Image not found', { status: 404 });
      return new Response(entry.data, {
        headers: {
          'Content-Type': entry.metadata?.contentType || 'image/jpeg',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    }

    // Use MongoDB Atlas automatically whenever MONGODB_URI is set in Netlify Env Vars
    if (await ensureMongoConnected(SERVICES_TEMPLATE)) {
      return await handleMongoRoute({
        req,
        url,
        pathname,
        method,
        jwtSecret: JWT_SECRET,
        tradeRules: TRADE_RULES,
        extraWorkCatalog: EXTRA_WORK_CATALOG,
        servicesTemplate: SERVICES_TEMPLATE,
        haversineDistanceMeters,
        saveUploadFile,
      });
    }

    if (method === 'GET' && pathname === '/api/health') {
      return json({
        ok: true,
        service: 'FixFlow API (Netlify + Blobs)',
        storage: 'netlify-blobs',
        timestamp: new Date().toISOString(),
      });
    }

    // Services Catalog
    if (method === 'GET' && pathname === '/api/services') {
      const { db } = await getDb();
      const tradeRole = url.searchParams.get('tradeRole');
      const rawServices =
        tradeRole && tradeRole !== 'ALL'
          ? db.services.filter((s) => s.tradeRole === tradeRole)
          : db.services;
      const seen = new Set();
      const services = rawServices.filter((s) => {
        const k = `${s.tradeRole}::${s.title}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      const workers = db.users
        .filter((u) => u.role === 'technician' && (!tradeRole || tradeRole === 'ALL' || u.tradeRole === tradeRole))
        .map((w) => ({
          _id: w._id,
          name: w.name,
          tradeRole: w.tradeRole,
          ratingAverage: w.ratingAverage,
          completedJobsCount: w.completedJobsCount,
          addressLabel: w.addressLabel,
          isVerified: w.isVerified,
          isOnline: w.isOnline,
        }));
      return json({ services, workers, tradeRules: TRADE_RULES, extraWorkCatalog: EXTRA_WORK_CATALOG });
    }

    // Demo Quick Login
    if (method === 'POST' && pathname === '/api/demo/quick-login') {
      const { email } = await req.json();
      if (!email) return json({ message: 'Demo account email is required.' }, 400);
      const { db } = await getDb();
      const user = db.users.find((u) => u.email === email.toLowerCase().trim());
      if (!user) return json({ message: `Account ${email} not found. Try Reset Demo.` }, 404);
      return json({ token: signToken(user), user: sanitizeUser(user) });
    }

    // Demo Reset
    if (method === 'POST' && pathname === '/api/demo/reset') {
      const store = getStore({ name: STATE_STORE, consistency: 'strong' });
      const seeded = await buildSeedState();
      await store.setJSON(STATE_KEY, seeded);
      return json({
        message: 'Demo data reset to clean Jaipur seed state.',
        usersCount: seeded.users.length,
        servicesCount: seeded.services.length,
      });
    }

    // Auth: Register
    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = await req.json();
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
      } = body;

      if (!name || !email || !password || !phone) {
        return json({ message: 'Name, email, password, and phone are required.' }, 400);
      }
      if (!['homeowner', 'technician'].includes(role)) {
        return json({ message: 'Registration role must be homeowner or technician.' }, 400);
      }
      if (
        role === 'technician' &&
        !['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CLEANING', 'CARPENTRY'].includes(tradeRole)
      ) {
        return json({ message: 'Please select a valid specialist trade for technician registration.' }, 400);
      }

      const passwordHash = await bcrypt.hash(password, 8);
      const cleanEmail = email.toLowerCase().trim();
      const parsedLng = Number.isFinite(Number(lng)) ? Number(lng) : 75.7873;
      const parsedLat = Number.isFinite(Number(lat)) ? Number(lat) : 26.9124;

      const res = await mutateDb((db) => {
        if (db.users.some((u) => u.email === cleanEmail)) {
          return { abort: true, status: 409, message: 'An account with this email already exists.' };
        }
        const user = {
          _id: newId(),
          name: name.trim(),
          email: cleanEmail,
          password: passwordHash,
          phone: phone.trim(),
          role,
          tradeRole: role === 'technician' ? tradeRole : 'NONE',
          isVerified: role === 'homeowner',
          isOnline: true,
          ratingAverage: 4.8,
          ratingCount: 0,
          completedJobsCount: 0,
          subscriptionPlan: 'none',
          addressLabel: addressLabel.trim(),
          kycDocumentNote:
            kycDocumentNote.trim() || (role === 'technician' ? 'Self-submitted ID & Trade Certificate' : ''),
          location: { type: 'Point', coordinates: [parsedLng, parsedLat] },
          createdAt: new Date().toISOString(),
        };
        db.users.push(user);
        return { user };
      });

      if (res.abort) return json({ message: res.message }, res.status);
      return json({ token: signToken(res.user), user: sanitizeUser(res.user) }, 201);
    }

    // Auth: Login
    if (method === 'POST' && pathname === '/api/auth/login') {
      const { email, password } = await req.json();
      if (!email || !password) return json({ message: 'Email and password are required.' }, 400);
      const { db } = await getDb();
      const user = db.users.find((u) => u.email === email.toLowerCase().trim());
      if (!user) return json({ message: 'Invalid email or password.' }, 401);
      const valid = await bcrypt.compare(password, user.password);
      if (!valid) return json({ message: 'Invalid email or password.' }, 401);
      return json({ token: signToken(user), user: sanitizeUser(user) });
    }

    // Auth: Me
    if (method === 'GET' && pathname === '/api/auth/me') {
      const { db } = await getDb();
      const user = getAuthUser(req, db);
      if (!user) return json({ message: 'Authentication required' }, 401);
      return json({ user: sanitizeUser(user) });
    }

    // Auth: Subscription
    if (method === 'PATCH' && pathname === '/api/auth/subscription') {
      const { subscriptionPlan } = await req.json();
      if (!['none', 'preventive_pro'].includes(subscriptionPlan)) {
        return json({ message: 'Invalid subscription plan.' }, 400);
      }
      const res = await mutateDb((db) => {
        const user = getAuthUser(req, db);
        if (!user) return { abort: true, status: 401, message: 'Authentication required' };
        user.subscriptionPlan = subscriptionPlan;
        return { user };
      });
      if (res.abort) return json({ message: res.message }, res.status);
      return json({ user: sanitizeUser(res.user) });
    }

    // Auth: Online status
    if (method === 'PATCH' && pathname === '/api/auth/online-status') {
      const { isOnline } = await req.json();
      const res = await mutateDb((db) => {
        const user = getAuthUser(req, db);
        if (!user) return { abort: true, status: 401, message: 'Authentication required' };
        if (user.role !== 'technician') {
          return { abort: true, status: 403, message: 'Only technicians can toggle online status.' };
        }
        user.isOnline = Boolean(isOnline);
        return { user };
      });
      if (res.abort) return json({ message: res.message }, res.status);
      return json({ user: sanitizeUser(res.user) });
    }

    // Auth: Location
    if (method === 'PATCH' && pathname === '/api/auth/location') {
      const { lat, lng, addressLabel } = await req.json();
      const parsedLat = Number(lat);
      const parsedLng = Number(lng);
      if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) {
        return json({ message: 'Valid lat and lng numbers are required.' }, 400);
      }
      const res = await mutateDb((db) => {
        const user = getAuthUser(req, db);
        if (!user) return { abort: true, status: 401, message: 'Authentication required' };
        user.location = { type: 'Point', coordinates: [parsedLng, parsedLat] };
        if (typeof addressLabel === 'string' && addressLabel.trim()) {
          user.addressLabel = addressLabel.trim();
        }
        return { user };
      });
      if (res.abort) return json({ message: res.message }, res.status);
      return json({ user: sanitizeUser(res.user) });
    }

    // Bookings: Check Nearby Workers (<= 15km)
    if (method === 'GET' && pathname === '/api/bookings/check-nearby') {
      const { db } = await getDb();
      const user = getAuthUser(req, db);
      if (!user) return json({ message: 'Authentication required' }, 401);
      const tradeRole = url.searchParams.get('tradeRole');
      const lat = Number(url.searchParams.get('lat'));
      const lng = Number(url.searchParams.get('lng'));
      if (!tradeRole || !Number.isFinite(lat) || !Number.isFinite(lng)) {
        return json({ message: 'tradeRole, lat, and lng are required.' }, 400);
      }

      const withDist = db.users
        .filter(
          (u) =>
            u.role === 'technician' &&
            u.tradeRole === tradeRole &&
            u.isVerified &&
            u.isOnline
        )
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

    // Bookings: GET
    if (method === 'GET' && pathname === '/api/bookings') {
      const { db } = await getDb();
      const user = getAuthUser(req, db);
      if (!user) return json({ message: 'Authentication required' }, 401);

      const sorted = [...db.bookings].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

      if (user.role === 'homeowner') {
        const bookings = sorted
          .filter((b) => b.homeownerId === user._id)
          .map((b) => populateBooking(b, db, user));
        return json({ bookings });
      }

      if (user.role === 'technician') {
        const assignedBookings = sorted
          .filter(
            (b) =>
              b.technicianId === user._id ||
              (b.preferredTechnicianId === user._id && b.status === 'CANCELLED')
          )
          .map((b) => populateBooking(b, db, user));

        let availableJobs = [];
        if (user.isVerified && user.isOnline && user.tradeRole !== 'NONE') {
          availableJobs = sorted
            .filter(
              (b) =>
                b.status === 'REQUESTED' &&
                b.tradeRole === user.tradeRole &&
                !(b.rejectedByTechnicianIds || []).includes(user._id) &&
                (!b.preferredTechnicianId || b.preferredTechnicianId === user._id)
            )
            .map((b) => {
              const hasCoords = Array.isArray(b.serviceLocation?.coordinates) && b.serviceLocation.coordinates.length === 2;
              const dist = hasCoords
                ? haversineDistanceMeters(user.location.coordinates, b.serviceLocation.coordinates)
                : null;
              return { ...populateBooking(b, db, user), distanceMeters: dist };
            })
            .filter(
              (b) =>
                b.locationSource === 'manual' ||
                b.preferredTechnicianId === user._id ||
                b.distanceMeters === null ||
                b.distanceMeters <= 15000
            );
        }
        return json({ assignedBookings, availableJobs });
      }

      const bookings = sorted.map((b) => populateBooking(b, db, user));
      return json({ bookings });
    }

    // Bookings: GET single (strict RBAC: only owner, assigned tech, or admin)
    const singleBookingMatch = pathname.match(/^\/api\/bookings\/([^/]+)$/);
    if (method === 'GET' && singleBookingMatch) {
      const { db } = await getDb();
      const user = getAuthUser(req, db);
      if (!user) return json({ message: 'Authentication required' }, 401);
      const booking = db.bookings.find((b) => b._id === singleBookingMatch[1]);
      if (!booking) return json({ message: 'Booking not found' }, 404);
      const isOwner = user.role === 'homeowner' && booking.homeownerId === user._id;
      const isAssignedTech = user.role === 'technician' && booking.technicianId === user._id;
      const isAdmin = user.role === 'admin';
      if (!isOwner && !isAssignedTech && !isAdmin) {
        return json({ message: 'Access forbidden: you do not have permission to view this booking.' }, 403);
      }
      return json({ booking: populateBooking(booking, db, user) });
    }

    // Bookings: CREATE CUSTOM PROBLEM (optional up to 3 photos)
    if (method === 'POST' && pathname === '/api/bookings/custom') {
      const fd = await req.formData();
      const tradeRole = String(fd.get('tradeRole') || '').trim();
      const customTitle = String(fd.get('customTitle') || '').trim();
      const customDescription = String(fd.get('customDescription') || '').trim();
      const additionalInstructions = String(fd.get('additionalInstructions') || '').trim();
      const address = String(fd.get('address') || '').trim();
      const lat = fd.get('lat');
      const lng = fd.get('lng');
      const scopeAccepted = String(fd.get('scopeAccepted') || '') === 'true';
      const preferredTechnicianId = String(fd.get('preferredTechnicianId') || '').trim();
      const requestedExtraRaw = fd.get('requestedExtraWork') || fd.get('extraWorkItems');
      const extraWorkNote = String(fd.get('extraWorkNote') || '').trim();
      const liveLocationConsent = String(fd.get('liveLocationConsent') || '') === 'true';

      if (!scopeAccepted) {
        return json(
          { message: 'You must tick the Scope-Lock agreement confirming the assessment & scope terms.' },
          400
        );
      }
      if (!['PLUMBING', 'ELECTRICAL', 'APPLIANCE_HVAC', 'CLEANING', 'CARPENTRY'].includes(tradeRole)) {
        return json({ message: 'Please choose a valid trade category for your custom problem.' }, 400);
      }
      if (!customTitle || customDescription.length < 10) {
        return json(
          { message: 'Please provide a problem title and a clear description (at least 10 characters).' },
          400
        );
      }

      const photoFiles = fd.getAll('photos').filter((f) => f && typeof f.arrayBuffer === 'function' && f.size > 0);
      if (photoFiles.length > 3) {
        return json({ message: 'You can upload up to 3 problem photos.' }, 400);
      }
      const customPhotoUrls = [];
      for (const file of photoFiles) {
        customPhotoUrls.push(await saveUploadFile(file));
      }

      let parsedExtra = [];
      if (requestedExtraRaw) {
        try {
          parsedExtra = JSON.parse(String(requestedExtraRaw));
        } catch {
          parsedExtra = [];
        }
      }

      const res = await mutateDb(async (db) => {
        const otpPlain = generateUniqueBlobOtp(db);
        const otpHash = await bcrypt.hash(otpPlain, 10);
        const user = getAuthUser(req, db);
        if (!user) return { abort: true, status: 401, message: 'Authentication required' };
        if (user.role !== 'homeowner') {
          return { abort: true, status: 403, message: 'Only homeowners can create custom bookings.' };
        }
        const coords = [
          Number.isFinite(Number(lng)) ? Number(lng) : user.location.coordinates[0],
          Number.isFinite(Number(lat)) ? Number(lat) : user.location.coordinates[1],
        ];
        const cleanAddress = address || user.addressLabel || 'Location confirmed';

        const allTradeTechs = db.users.filter(
          (u) => u.role === 'technician' && u.tradeRole === tradeRole && u.isVerified && u.isOnline
        );
        const nearbyTechs = allTradeTechs.filter(
          (t) => haversineDistanceMeters(t.location.coordinates, coords) <= 15000
        );
        if (nearbyTechs.length === 0) {
          const nearestMeters = allTradeTechs
            .map((t) => haversineDistanceMeters(t.location.coordinates, coords))
            .sort((a, b) => a - b)[0];
          const distText = Number.isFinite(nearestMeters)
            ? `Nearest verified worker is ${(nearestMeters / 1000).toFixed(1)} km away (limit: 15 km).`
            : 'No verified online workers are currently available in this trade.';
          return {
            abort: true,
            status: 400,
            message: `Cannot book custom request: No verified ${tradeRole} worker is nearby your location. ${distText}`,
          };
        }

        let chosenTech = null;
        if (preferredTechnicianId) {
          chosenTech = nearbyTechs.find((t) => t._id === preferredTechnicianId);
          if (!chosenTech) {
            return {
              abort: true,
              status: 400,
              message: 'The selected worker is offline, unverified, or more than 15 km away.',
            };
          }
        }

        const resolvedExtras = resolveExtraWorkItems(tradeRole, parsedExtra);
        const extraWorkCharge = resolvedExtras.reduce((sum, item) => sum + item.price, 0);
        const basePrice = CUSTOM_VISIT_BASE_FEE;
        const grossSubtotal = basePrice + extraWorkCharge;
        const discountAmount = user.subscriptionPlan === 'preventive_pro' ? Math.round(grossSubtotal * 0.15) : 0;
        const totalAmount = Math.max(0, grossSubtotal - discountAmount);
        const now = new Date().toISOString();

        const booking = {
          _id: newId(),
          homeownerId: user._id,
          technicianId: null,
          rejectedByTechnicianIds: [],
          preferredTechnicianId: chosenTech ? chosenTech._id : null,
          serviceId: null,
          tradeRole,
          isCustom: true,
          customTitle,
          customDescription,
          additionalInstructions,
          customPhotoUrls,
          serviceLocation: { type: 'Point', coordinates: coords, address: cleanAddress },
          userLiveLocation: null,
          liveLocationConsent,
          locationSharingActive: false,
          status: 'REQUESTED',
          scopeAcceptedByCustomer: true,
          basePrice,
          requestedExtraWork: resolvedExtras,
          extraWorkNote,
          extraWorkCharge,
          discountAmount,
          approvedAddOns: [],
          pendingAddOn: null,
          totalAmount,
          paymentStatus: 'HELD_IN_ESCROW',
          otpHash,
          otpPlainForOwner: otpPlain,
          otpInvalidated: false,
          otpAttempts: 0,
          beforePhotoUrl: null,
          afterPhotoUrl: null,
          scopeRefusalFlag: false,
          disputeReason: '',
          disputeResolvedNote: '',
          rating: null,
          ratingComment: '',
          ratingQuarantined: false,
          completedAt: null,
          messages: [],
          timeline: [
            {
              label: `Custom Problem request "${customTitle}" placed (₹${totalAmount} held in escrow)`,
              at: now,
            },
          ],
          createdAt: now,
        };
        db.bookings.push(booking);

        const matchedTechniciansCount = chosenTech ? 1 : nearbyTechs.length;
        return { booking: populateBooking(booking, db, user), matchedTechniciansCount };
      });

      if (res.abort) return json({ message: res.message }, res.status);
      return json(
        { booking: res.booking, matchedTechniciansCount: res.matchedTechniciansCount },
        201
      );
    }

    // Bookings: CREATE (standard + manual or GPS English address)
    if (method === 'POST' && pathname === '/api/bookings') {
      const body = await req.json();
      const {
        serviceId,
        address,
        lat,
        lng,
        locationSource,
        bookingCode,
        issueDescription,
        preferredSlot,
        customerPhone,
        scopeAccepted,
        preferredTechnicianId,
        requestedExtraWork,
        extraWorkItems,
        extraWorkNote,
        liveLocationConsent,
      } = body;
      if (!scopeAccepted) {
        return json(
          {
            message:
              'You must tick the Scope-Lock agreement confirming the worker will only perform the booked task.',
          },
          400
        );
      }

      const res = await mutateDb(async (db) => {
        const otpPlain = generateUniqueBlobOtp(db);
        const otpHash = await bcrypt.hash(otpPlain, 10);
        const user = getAuthUser(req, db);
        if (!user) return { abort: true, status: 401, message: 'Authentication required' };
        if (user.role !== 'homeowner') {
          return { abort: true, status: 403, message: 'Only homeowners can create bookings.' };
        }
        const service = db.services.find((s) => s._id === serviceId);
        if (!service) return { abort: true, status: 404, message: 'Selected repair service not found.' };

        const hasGpsCoords =
          lat !== null &&
          lng !== null &&
          lat !== '' &&
          lng !== '' &&
          Number.isFinite(Number(lat)) &&
          Number.isFinite(Number(lng));
        const resolvedSource = locationSource === 'manual' ? 'manual' : hasGpsCoords ? 'gps' : 'manual';
        const coords = resolvedSource === 'gps' ? [Number(lng), Number(lat)] : null;
        const cleanAddress = String(address || '').trim();
        if (!cleanAddress) {
          return {
            abort: true,
            status: 400,
            message: 'Please share your current GPS location or enter an English street address.',
          };
        }

        const allTradeTechs = db.users.filter(
          (u) => u.role === 'technician' && u.tradeRole === service.tradeRole && u.isVerified && u.isOnline
        );
        const nearbyTechs = coords
          ? allTradeTechs.filter((t) => haversineDistanceMeters(t.location.coordinates, coords) <= 15000)
          : allTradeTechs;
        const dispatchPool = nearbyTechs.length > 0 ? nearbyTechs : allTradeTechs;

        let chosenTech = null;
        if (preferredTechnicianId) {
          chosenTech =
            dispatchPool.find((t) => t._id === String(preferredTechnicianId)) ||
            db.users.find((u) => u._id === String(preferredTechnicianId) && u.role === 'technician');
          if (!chosenTech) {
            return {
              abort: true,
              status: 400,
              message: 'Selected worker was not found.',
            };
          }
        }

        const resolvedExtras = resolveExtraWorkItems(service.tradeRole, requestedExtraWork || extraWorkItems);
        const extraWorkCharge = resolvedExtras.reduce((sum, item) => sum + item.price, 0);
        const basePrice = service.fixedPrice;
        const grossSubtotal = basePrice + extraWorkCharge;
        const discountAmount =
          user.subscriptionPlan === 'preventive_pro' ? Math.round(grossSubtotal * 0.15) : 0;
        const totalAmount = Math.max(0, grossSubtotal - discountAmount);
        const now = new Date().toISOString();
        const cleanBookingCode = String(bookingCode || `BK-${Date.now()}`).trim();

        const booking = {
          _id: newId(),
          bookingCode: cleanBookingCode,
          homeownerId: user._id,
          technicianId: null,
          rejectedByTechnicianIds: [],
          preferredTechnicianId: chosenTech ? chosenTech._id : null,
          serviceId: service._id,
          tradeRole: service.tradeRole,
          isCustom: false,
          customTitle: '',
          customDescription: '',
          additionalInstructions: '',
          customPhotoUrls: [],
          issueDescription: String(issueDescription || '').trim(),
          preferredSlot: String(preferredSlot || '').trim(),
          customerPhone: String(customerPhone || user.phone || '').trim(),
          locationSource: resolvedSource,
          englishAddress: cleanAddress,
          serviceLocation: coords
            ? { type: 'Point', coordinates: coords, address: cleanAddress }
            : { address: cleanAddress },
          userLiveLocation: null,
          liveLocationConsent: resolvedSource === 'gps' ? Boolean(liveLocationConsent === true || liveLocationConsent === 'true') : false,
          locationSharingActive: false,
          status: 'REQUESTED',
          scopeAcceptedByCustomer: true,
          basePrice,
          requestedExtraWork: resolvedExtras,
          extraWorkNote: (extraWorkNote || '').trim(),
          extraWorkCharge,
          discountAmount,
          approvedAddOns: [],
          pendingAddOn: null,
          totalAmount,
          paymentStatus: 'HELD_IN_ESCROW',
          otpHash,
          otpPlainForOwner: otpPlain,
          otpInvalidated: false,
          otpAttempts: 0,
          beforePhotoUrl: null,
          afterPhotoUrl: null,
          scopeRefusalFlag: false,
          disputeReason: '',
          disputeResolvedNote: '',
          rating: null,
          ratingComment: '',
          ratingQuarantined: false,
          completedAt: null,
          cancelledAt: null,
          cancellationReason: '',
          messages: [],
          timeline: [
            {
              label: chosenTech
                ? `Booked (${cleanBookingCode}) specifically for ${chosenTech.name} (₹${totalAmount} held in escrow)`
                : `Booking (${cleanBookingCode}) placed for verified workers (₹${totalAmount} held in escrow)`,
              at: now,
            },
          ],
          createdAt: now,
        };
        db.bookings.push(booking);

        const matchedTechniciansCount = chosenTech ? 1 : dispatchPool.length;
        return { booking: populateBooking(booking, db, user), matchedTechniciansCount };
      });

      if (res.abort) return json({ message: res.message }, res.status);
      return json(
        { booking: res.booking, matchedTechniciansCount: res.matchedTechniciansCount },
        201
      );
    }

    // Booking sub-routes: /api/bookings/:id/:action
    const bookingMatch = pathname.match(/^\/api\/bookings\/([^/]+)\/([^/]+)$/);
    if (bookingMatch) {
      const [, bookingId, action] = bookingMatch;

      // TOGGLE LIVE LOCATION SHARING CONSENT (Owner only)
      if (method === 'PATCH' && action === 'location-sharing') {
        const body = await req.json().catch(() => ({}));
        const active = Boolean(body?.active);
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (user.role !== 'homeowner' || booking.homeownerId !== user._id) {
            return { abort: true, status: 403, message: 'Only the booking owner can control location sharing.' };
          }
          if (!active) {
            booking.liveLocationConsent = false;
            booking.locationSharingActive = false;
            booking.userLiveLocation = null;
            booking.timeline.push({ label: 'Customer stopped live location sharing.', at: new Date().toISOString() });
            return { booking: populateBooking(booking, db, user) };
          }
          if (!ASSIGNED_SHARING_STATUSES.includes(booking.status)) {
            return {
              abort: true,
              status: 400,
              message: 'Live location sharing activates only once a worker is assigned and before completion.',
            };
          }
          booking.liveLocationConsent = true;
          booking.locationSharingActive = true;
          const latNum = Number(body?.lat);
          const lngNum = Number(body?.lng);
          if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
            booking.userLiveLocation = { coordinates: [lngNum, latNum], updatedAt: new Date().toISOString() };
          }
          booking.timeline.push({
            label: 'Customer explicitly enabled live location sharing for assigned worker.',
            at: new Date().toISOString(),
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking });
      }

      // UPDATE LIVE USER LOCATION (Owner only while assigned & explicitly consented)
      if (method === 'PATCH' && action === 'live-location') {
        const body = await req.json().catch(() => ({}));
        const latNum = Number(body.lat);
        const lngNum = Number(body.lng);
        if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
          return json({ message: 'Valid numeric lat and lng are required.' }, 400);
        }
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (user.role !== 'homeowner' || booking.homeownerId !== user._id) {
            return { abort: true, status: 403, message: 'Only the booking owner can update live location.' };
          }
          if (
            !ASSIGNED_SHARING_STATUSES.includes(booking.status) ||
            !booking.locationSharingActive ||
            !booking.liveLocationConsent
          ) {
            return {
              abort: true,
              status: 400,
              message:
                'Live location sharing is not active (requires worker assignment and your explicit sharing consent).',
            };
          }
          booking.userLiveLocation = {
            coordinates: [lngNum, latNum],
            updatedAt: new Date().toISOString(),
          };
          booking.serviceLocation = {
            ...booking.serviceLocation,
            coordinates: [lngNum, latNum],
          };
          return { userLiveLocation: booking.userLiveLocation };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ ok: true, userLiveLocation: res.userLiveLocation });
      }

      // REJECT INCOMING BOOKING (Technician only)
      if (method === 'PATCH' && action === 'reject') {
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          if (user.role !== 'technician') return { abort: true, status: 403, message: 'Technicians only.' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.status !== 'REQUESTED') {
            return { abort: true, status: 400, message: 'Only unassigned incoming bookings can be rejected.' };
          }
          if (!Array.isArray(booking.rejectedByTechnicianIds)) booking.rejectedByTechnicianIds = [];
          if (!booking.rejectedByTechnicianIds.includes(user._id)) {
            booking.rejectedByTechnicianIds.push(user._id);
          }
          if (booking.preferredTechnicianId === user._id) {
            booking.preferredTechnicianId = null;
          }
          booking.timeline.push({
            label: `Request declined by ${user.name}; reassigned to nearby pool`,
            at: new Date().toISOString(),
          });
          return { ok: true };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ message: 'Booking declined and removed from your feed.' });
      }

      // CANCEL BOOKING (Homeowner owner only before completion)
      if (method === 'PATCH' && action === 'cancel') {
        const body = await req.json().catch(() => ({}));
        const reason = String(body?.reason || body?.cancellationReason || 'Cancelled by customer').trim();
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (user.role !== 'homeowner' || booking.homeownerId !== user._id) {
            return { abort: true, status: 403, message: 'Only the booking owner can cancel.' };
          }
          if (['COMPLETED', 'CANCELLED'].includes(booking.status)) {
            return { abort: true, status: 400, message: `Booking is already ${booking.status.toLowerCase()}.` };
          }
          const now = new Date().toISOString();
          booking.status = 'CANCELLED';
          booking.paymentStatus = 'REFUNDED';
          booking.cancelledAt = now;
          booking.cancellationReason = reason;
          booking.liveLocationConsent = false;
          booking.locationSharingActive = false;
          booking.userLiveLocation = null;
          booking.otpHash = null;
          booking.otpPlainForOwner = null;
          booking.otpInvalidated = true;
          booking.timeline.push({
            label: `Booking cancelled by customer (${reason}); escrow refunded and OTP/live location stopped`,
            at: now,
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking });
      }

      // ACCEPT (Atomic via ETag retry)
      if (method === 'PATCH' && action === 'accept') {
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          if (user.role !== 'technician') return { abort: true, status: 403, message: 'Technicians only.' };
          if (!user.isVerified) {
            return {
              abort: true,
              status: 403,
              message: 'Your KYC verification is pending Manager approval before you can accept jobs.',
            };
          }
          if (!user.isOnline) {
            return { abort: true, status: 400, message: 'Switch to Online mode before accepting jobs.' };
          }
          const booking = db.bookings.find(
            (b) => b._id === bookingId && b.status === 'REQUESTED' && b.tradeRole === user.tradeRole
          );
          if (!booking) {
            return {
              abort: true,
              status: 409,
              message: 'Too late! This job was already claimed by another verified worker or cancelled.',
            };
          }
          if (booking.preferredTechnicianId && booking.preferredTechnicianId !== user._id) {
            return {
              abort: true,
              status: 403,
              message: 'Customer specifically booked another nearby worker for this job.',
            };
          }
          booking.status = 'ASSIGNED';
          booking.technicianId = user._id;
          booking.locationSharingActive = Boolean(booking.liveLocationConsent);
          if (booking.liveLocationConsent && booking.serviceLocation?.coordinates?.length === 2) {
            booking.userLiveLocation = {
              coordinates: booking.serviceLocation.coordinates,
              updatedAt: new Date().toISOString(),
            };
          }
          booking.timeline.push({
            label: `Accepted by ${user.name} (atomic lock)`,
            at: new Date().toISOString(),
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking });
      }

      // ARRIVE
      if (method === 'PATCH' && action === 'arrive') {
        const body = await req.json().catch(() => ({}));
        const latNum = Number(body.lat);
        const lngNum = Number(body.lng);
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.technicianId !== user._id) {
            return { abort: true, status: 403, message: 'You are not assigned to this booking.' };
          }
          if (booking.status !== 'ASSIGNED') {
            return { abort: true, status: 400, message: `Cannot mark arrival from status ${booking.status}.` };
          }

          const techCoords =
            Number.isFinite(latNum) && Number.isFinite(lngNum) ? [lngNum, latNum] : user.location.coordinates;
          if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
            user.location = { type: 'Point', coordinates: techCoords };
          }
          const targetCoords =
            booking.userLiveLocation?.coordinates?.length === 2
              ? booking.userLiveLocation.coordinates
              : booking.serviceLocation?.coordinates;

          let distanceMeters = null;
          if (Array.isArray(targetCoords) && targetCoords.length === 2) {
            distanceMeters = haversineDistanceMeters(techCoords, targetCoords);
            if (distanceMeters > MAX_ARRIVAL_METERS && !booking.preferredTechnicianId) {
              return {
                abort: true,
                status: 400,
                message: `Geofence check: You are ${distanceMeters}m away from the customer's live location (must be within ${MAX_ARRIVAL_METERS}m).`,
              };
            }
          }

          booking.status = 'ARRIVED';
          booking.timeline.push({
            label: Number.isFinite(distanceMeters)
              ? `Worker arrived (${distanceMeters}m from address)`
              : 'Worker arrived at customer English address',
            at: new Date().toISOString(),
          });
          return { booking: populateBooking(booking, db, user), distanceMeters };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking, distanceMeters: res.distanceMeters });
      }

      // BEFORE PHOTO
      if (method === 'POST' && action === 'before-photo') {
        const fd = await req.formData();
        const file = fd.get('photo');
        const photoUrl = await saveUploadFile(file);

        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.technicianId !== user._id) {
            return { abort: true, status: 403, message: 'Not assigned to this booking.' };
          }
          if (booking.status !== 'ARRIVED') {
            return {
              abort: true,
              status: 400,
              message: 'You must mark arrival before uploading the Before Photo.',
            };
          }
          booking.beforePhotoUrl = photoUrl;
          booking.beforePhotoMeta = {
            lat: user.location.coordinates[1],
            lng: user.location.coordinates[0],
            capturedAt: new Date().toISOString(),
          };
          booking.status = 'IN_PROGRESS';
          booking.timeline.push({
            label: 'Before Photo uploaded — repair started',
            at: new Date().toISOString(),
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking });
      }

      // PROPOSE REVISED PRICE FOR ADDITIONAL / CUSTOM WORK (Worker proposes -> User approves via addon-respond)
      if (method === 'POST' && action === 'propose-price') {
        const body = await req.json();
        const cleanDesc = String(body.description || body.title || '').trim();
        const numericPrice = Math.round(Number(body.price));
        if (!cleanDesc || !Number.isFinite(numericPrice) || numericPrice < 50 || numericPrice > 25000) {
          return json(
            { message: 'Provide a clear work description and a valid assessment amount between ₹50 and ₹25,000.' },
            400
          );
        }
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.technicianId !== user._id) {
            return { abort: true, status: 403, message: 'Not assigned to this booking.' };
          }
          if (!['ARRIVED', 'IN_PROGRESS'].includes(booking.status)) {
            return {
              abort: true,
              status: 400,
              message: 'Revised quotes can only be proposed after arrival or during active work.',
            };
          }
          booking.pendingAddOn = { name: `Additional Work Quote: ${cleanDesc}`, price: numericPrice };
          booking.status = 'ADDON_PENDING';
          booking.timeline.push({
            label: `Worker proposed revised quote: ${cleanDesc} (+₹${numericPrice}) — awaiting customer approval`,
            at: new Date().toISOString(),
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking });
      }

      // REQUEST SPARE PART ADDON
      if (method === 'POST' && action === 'addon') {
        const { addOnName } = await req.json();
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.technicianId !== user._id) {
            return { abort: true, status: 403, message: 'Not assigned to this booking.' };
          }
          if (booking.status !== 'IN_PROGRESS') {
            return {
              abort: true,
              status: 400,
              message: 'Spare parts can only be requested while repair is In Progress.',
            };
          }
          const service = db.services.find((s) => s._id === booking.serviceId);
          const allowedItem = service?.allowedAddOns?.find((a) => a.name === addOnName);
          if (!allowedItem) {
            return {
              abort: true,
              status: 400,
              message: 'Only spare parts from the fixed Admin-capped rate card are allowed.',
            };
          }
          booking.pendingAddOn = { name: allowedItem.name, price: allowedItem.price };
          booking.status = 'ADDON_PENDING';
          booking.timeline.push({
            label: `Spare part requested: ${allowedItem.name} (₹${allowedItem.price})`,
            at: new Date().toISOString(),
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking });
      }

      // RESPOND TO SPARE PART ADDON
      if (method === 'PATCH' && action === 'addon-respond') {
        const { approve } = await req.json();
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.homeownerId !== user._id) {
            return { abort: true, status: 403, message: 'Not your booking.' };
          }
          if (booking.status !== 'ADDON_PENDING' || !booking.pendingAddOn) {
            return { abort: true, status: 400, message: 'No pending spare part request to respond to.' };
          }
          const part = booking.pendingAddOn;
          if (approve) {
            booking.approvedAddOns.push({ name: part.name, price: part.price });
            booking.totalAmount += part.price;
            booking.timeline.push({
              label: `Customer approved spare part: ${part.name} (+₹${part.price} added to escrow)`,
              at: new Date().toISOString(),
            });
          } else {
            booking.timeline.push({
              label: `Customer declined spare part: ${part.name}`,
              at: new Date().toISOString(),
            });
          }
          booking.pendingAddOn = null;
          booking.status = booking.beforePhotoUrl ? 'IN_PROGRESS' : 'ARRIVED';
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking });
      }

      // VERIFY START OTP (Worker enters customer's 4-digit Start OTP -> moves job to IN_PROGRESS)
      if (method === 'POST' && action === 'verify-otp') {
        const body = await req.json().catch(() => ({}));
        const otp = String(body.otp || '').trim();
        if (!/^\d{4}$/.test(otp)) {
          return json({ message: 'Enter the valid 4-digit Start OTP from the customer.' }, 400);
        }
        const { db: previewDb } = await getDb();
        const previewBooking = previewDb.bookings.find((b) => b._id === bookingId);
        if (!previewBooking) return json({ message: 'Booking not found' }, 404);
        if (previewBooking.otpInvalidated || !previewBooking.otpHash) {
          return json({ message: 'This booking OTP has already been verified or invalidated.' }, 400);
        }
        if (previewBooking.otpAttempts >= 3) {
          return json({ message: 'Maximum OTP attempts (3) reached.' }, 429);
        }
        if (
          previewBooking.otpLastAttemptAt &&
          Date.now() - new Date(previewBooking.otpLastAttemptAt).getTime() < OTP_ATTEMPT_COOLDOWN_MS
        ) {
          return json(
            { message: 'Too many rapid OTP verification attempts. Wait 3 seconds before retrying.' },
            429
          );
        }
        const isMatch = await bcrypt.compare(otp, previewBooking.otpHash);

        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.technicianId !== user._id) {
            return { abort: true, status: 403, message: 'Not assigned to this booking.' };
          }
          if (!['ASSIGNED', 'ARRIVED'].includes(booking.status)) {
            return { abort: true, status: 400, message: `Cannot verify Start OTP from status ${booking.status}.` };
          }
          if (booking.otpInvalidated || !booking.otpHash) {
            return { abort: true, status: 400, message: 'This booking OTP has already been verified or invalidated.' };
          }
          if (!isMatch) {
            booking.otpAttempts += 1;
            booking.otpLastAttemptAt = new Date().toISOString();
            return {
              abort: false,
              wrongOtp: true,
              remaining: Math.max(0, 3 - booking.otpAttempts),
            };
          }
          booking.otpVerified = true;
          booking.otpVerifiedAt = new Date().toISOString();
          booking.otpInvalidated = true;
          booking.otpHash = null;
          booking.otpPlainForOwner = null;
          booking.status = 'IN_PROGRESS';
          booking.timeline.push({
            label: 'Customer 4-digit Start OTP verified — work is now In Progress',
            at: booking.otpVerifiedAt,
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        if (res.wrongOtp) {
          return json(
            { message: `Incorrect 4-digit Start OTP (${res.remaining} attempts remaining).` },
            400
          );
        }
        return json({ booking: res.booking });
      }

      // COLLECT PAYMENT (ONLINE_QR or CASH -> marks job COMPLETED + syncs digital receipt)
      if (method === 'POST' && action === 'collect-payment') {
        const body = await req.json().catch(() => ({}));
        const paymentMethod = String(body.paymentMethod || '').toUpperCase().trim();
        if (!['ONLINE_QR', 'CASH'].includes(paymentMethod)) {
          return json({ message: 'Payment method must be ONLINE_QR or CASH.' }, 400);
        }
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.technicianId !== user._id) {
            return { abort: true, status: 403, message: 'Not assigned to this booking.' };
          }
          if (booking.status !== 'IN_PROGRESS') {
            return {
              abort: true,
              status: 400,
              message: `Finish Work & Collect Payment requires In Progress status (current: ${booking.status}).`,
            };
          }
          const completedAt = new Date().toISOString();
          booking.status = 'COMPLETED';
          booking.completedAt = completedAt;
          booking.paymentMethod = paymentMethod;
          booking.paymentStatus = paymentMethod === 'ONLINE_QR' ? 'PAID_ONLINE_QR' : 'PAID_CASH';
          booking.otpPlainForOwner = null;
          booking.otpHash = null;
          booking.otpInvalidated = true;
          booking.liveLocationConsent = false;
          booking.locationSharingActive = false;
          booking.userLiveLocation = null;
          booking.timeline.push({
            label:
              paymentMethod === 'ONLINE_QR'
                ? `Work finished — ₹${booking.totalAmount} settled via FixFlow Company UPI QR`
                : `Work finished — ₹${booking.totalAmount} collected via Cash Payment`,
            at: completedAt,
          });
          user.completedJobsCount = (user.completedJobsCount || 0) + 1;
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking });
      }

      // COMPLETE WITH AFTER PHOTO + 4-DIGIT OTP
      if (method === 'POST' && action === 'complete') {
        const fd = await req.formData();
        const file = fd.get('photo');
        const otp = String(fd.get('otp') || '').trim();
        if (!/^\d{4}$/.test(otp)) {
          return json({ message: 'Enter the valid 4-digit Secret Code from the customer.' }, 400);
        }

        // Check OTP before saving blob if possible, or verify inside mutateDb
        const { db: previewDb } = await getDb();
        const previewBooking = previewDb.bookings.find((b) => b._id === bookingId);
        if (!previewBooking) return json({ message: 'Booking not found' }, 404);
        if (previewBooking.otpInvalidated || !previewBooking.otpHash) {
          return json({ message: 'OTP for this booking has already been invalidated.' }, 400);
        }
        if (previewBooking.otpAttempts >= 3) {
          return json(
            {
              message:
                'Maximum OTP attempts (3) reached. Use "Customer Refusing Secret Code — Report Problem" to escalate to Manager.',
            },
            429
          );
        }
        if (
          previewBooking.otpLastAttemptAt &&
          Date.now() - new Date(previewBooking.otpLastAttemptAt).getTime() < OTP_ATTEMPT_COOLDOWN_MS
        ) {
          return json(
            { message: 'Too many rapid OTP verification attempts. Wait 3 seconds before retrying.' },
            429
          );
        }
        const isMatch = await bcrypt.compare(otp, previewBooking.otpHash);
        const photoUrl = isMatch ? await saveUploadFile(file) : null;

        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.technicianId !== user._id) {
            return { abort: true, status: 403, message: 'Not assigned to this booking.' };
          }
          if (booking.status !== 'IN_PROGRESS') {
            return {
              abort: true,
              status: 400,
              message: `Cannot complete job from status ${booking.status}.`,
            };
          }
          if (booking.otpInvalidated || !booking.otpHash) {
            return { abort: true, status: 400, message: 'OTP for this booking has already been invalidated.' };
          }
          if (!booking.beforePhotoUrl) {
            return { abort: true, status: 400, message: 'Before Photo is mandatory before completion.' };
          }
          if (!isMatch) {
            booking.otpAttempts += 1;
            booking.otpLastAttemptAt = new Date().toISOString();
            return {
              abort: false,
              wrongOtp: true,
              remaining: Math.max(0, 3 - booking.otpAttempts),
            };
          }
          const completedAt = new Date().toISOString();
          booking.afterPhotoUrl = photoUrl;
          booking.afterPhotoMeta = {
            lat: user.location.coordinates[1],
            lng: user.location.coordinates[0],
            capturedAt: completedAt,
          };
          booking.status = 'COMPLETED';
          booking.paymentStatus = 'RELEASED_TO_TECH';
          booking.completedAt = completedAt;
          booking.liveLocationConsent = false;
          booking.locationSharingActive = false;
          booking.userLiveLocation = null;
          booking.otpHash = null;
          booking.otpPlainForOwner = null;
          booking.otpInvalidated = true;
          booking.timeline.push({
            label: `Completed with After Photo & 4-digit Secret Code. ₹${booking.totalAmount} released to worker.`,
            at: completedAt,
          });
          user.completedJobsCount = (user.completedJobsCount || 0) + 1;
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        if (res.wrongOtp) {
          return json(
            { message: `Incorrect 4-digit Secret Code (${res.remaining} attempts remaining).` },
            400
          );
        }
        return json({ booking: res.booking });
      }

      // DISPUTE OTP (OTP Hostage Override)
      if (method === 'POST' && action === 'dispute-otp') {
        const fd = await req.formData();
        const file = fd.get('photo');
        const reason = String(fd.get('reason') || '').trim();
        const photoUrl = await saveUploadFile(file);

        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.technicianId !== user._id) {
            return { abort: true, status: 403, message: 'Not assigned to this booking.' };
          }
          if (!['IN_PROGRESS', 'ADDON_PENDING'].includes(booking.status)) {
            return {
              abort: true,
              status: 400,
              message: 'OTP dispute can only be triggered during active repair.',
            };
          }
          booking.afterPhotoUrl = photoUrl;
          booking.afterPhotoMeta = {
            lat: user.location.coordinates[1],
            lng: user.location.coordinates[0],
            capturedAt: new Date().toISOString(),
          };
          booking.pendingAddOn = null;
          booking.status = 'OTP_DISPUTE_HOLD';
          booking.paymentStatus = 'DISPUTE_FROZEN';
          booking.scopeRefusalFlag = true;
          booking.disputeReason =
            reason || 'Customer demanded unbooked free extra work and withheld the 4-digit Secret Code.';
          booking.timeline.push({
            label: 'Worker uploaded After Photo & reported Secret Code refusal — escalated to Manager',
            at: new Date().toISOString(),
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking });
      }

      // RATE WORKER (Revenge Rating Quarantine Shield)
      if (method === 'POST' && action === 'rate') {
        const { rating, comment } = await req.json();
        const numRating = Number(rating);
        if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
          return json({ message: 'Rating must be between 1 and 5 stars.' }, 400);
        }
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.homeownerId !== user._id) return { abort: true, status: 403, message: 'Not your booking.' };
          if (!['COMPLETED', 'OTP_DISPUTE_HOLD'].includes(booking.status)) {
            return { abort: true, status: 400, message: 'You can only rate finished or disputed jobs.' };
          }
          if (booking.rating !== null) {
            return { abort: true, status: 400, message: 'You have already submitted a rating for this repair.' };
          }
          const isRevengeRating = booking.scopeRefusalFlag && numRating < 3;
          booking.rating = numRating;
          booking.ratingComment = (comment || '').trim();
          booking.ratingQuarantined = isRevengeRating;
          booking.timeline.push({
            label: isRevengeRating
              ? `Customer left ${numRating}★ rating during scope dispute — auto-quarantined to protect worker`
              : `Customer rated repair ${numRating}★`,
            at: new Date().toISOString(),
          });
          if (!isRevengeRating && booking.technicianId) {
            const tech = db.users.find((u) => u._id === booking.technicianId);
            if (tech) {
              const count = tech.ratingCount || 1;
              tech.ratingAverage = Number(((tech.ratingAverage * count + numRating) / (count + 1)).toFixed(2));
              tech.ratingCount = count + 1;
            }
          }
          return { booking: populateBooking(booking, db, user), quarantined: isRevengeRating };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking, quarantined: res.quarantined });
      }

      // JOB CHAT MESSAGES
      if (method === 'POST' && action === 'messages') {
        const { text } = await req.json();
        const cleanText = String(text || '').trim();
        if (!cleanText) return json({ message: 'Message cannot be empty.' }, 400);
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === bookingId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          const isAllowed =
            booking.homeownerId === user._id ||
            booking.technicianId === user._id ||
            user.role === 'admin';
          if (!isAllowed) {
            return { abort: true, status: 403, message: 'Not authorized to message on this booking.' };
          }
          booking.messages.push({
            _id: newId(),
            senderId: user._id,
            senderName: user.name,
            senderRole: user.role,
            text: cleanText,
            createdAt: new Date().toISOString(),
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ booking: res.booking }, 201);
      }
    }

    // ADMIN ROUTES
    if (method === 'GET' && pathname === '/api/admin/overview') {
      const { db } = await getDb();
      const user = getAuthUser(req, db);
      if (!user) return json({ message: 'Authentication required' }, 401);
      if (user.role !== 'admin') return json({ message: 'Access forbidden for your role' }, 403);

      const technicians = db.users
        .filter((u) => u.role === 'technician')
        .sort((a, b) => Number(a.isVerified) - Number(b.isVerified))
        .map(sanitizeUser);

      const cleanBookings = [...db.bookings]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((b) => populateBooking(b, db, user));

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
      const techId = techVerifyMatch[1];
      const body = await req.json().catch(() => ({}));
      const res = await mutateDb((db) => {
        const user = getAuthUser(req, db);
        if (!user) return { abort: true, status: 401, message: 'Authentication required' };
        if (user.role !== 'admin') return { abort: true, status: 403, message: 'Admin only' };
        const tech = db.users.find((u) => u._id === techId && u.role === 'technician');
        if (!tech) return { abort: true, status: 404, message: 'Technician not found' };
        tech.isVerified = body.isVerified !== undefined ? Boolean(body.isVerified) : true;
        return { technician: sanitizeUser(tech) };
      });
      if (res.abort) return json({ message: res.message }, res.status);
      return json({ technician: res.technician });
    }

    const resolveMatch = pathname.match(/^\/api\/admin\/bookings\/([^/]+)\/resolve-dispute$/);
    if (method === 'PATCH' && resolveMatch) {
      const bookingId = resolveMatch[1];
      const body = await req.json().catch(() => ({}));
      const res = await mutateDb((db) => {
        const user = getAuthUser(req, db);
        if (!user) return { abort: true, status: 401, message: 'Authentication required' };
        if (user.role !== 'admin') return { abort: true, status: 403, message: 'Admin only' };
        const booking = db.bookings.find((b) => b._id === bookingId);
        if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
        if (booking.status !== 'OTP_DISPUTE_HOLD') {
          return { abort: true, status: 400, message: 'Booking is not currently in OTP dispute hold.' };
        }
        const now = new Date().toISOString();
        booking.status = 'COMPLETED';
        booking.paymentStatus = 'RELEASED_TO_TECH';
        booking.completedAt = now;
        booking.locationSharingActive = false;
        booking.userLiveLocation = null;
        booking.otpHash = null;
        booking.otpPlainForOwner = null;
        booking.otpInvalidated = true;
        booking.disputeResolvedNote =
          (body.note || '').trim() ||
          'Manager verified Before & After photo evidence. Scope honored; payout released to worker.';
        if (booking.rating !== null && booking.rating < 3) {
          booking.ratingQuarantined = true;
        }
        booking.timeline.push({
          label: `Manager audited photos & released ₹${booking.totalAmount} payout to worker`,
          at: now,
        });
        if (booking.technicianId) {
          const tech = db.users.find((u) => u._id === booking.technicianId);
          if (tech) tech.completedJobsCount = (tech.completedJobsCount || 0) + 1;
        }
        return { booking: populateBooking(booking, db, user) };
      });
      if (res.abort) return json({ message: res.message }, res.status);
      return json({ booking: res.booking });
    }

    // Unified REST routes: PATCH /api/bookings/:id and DELETE /api/bookings/:id (Blobs fallback)
    const restBookingMatch = pathname.match(/^\/api\/bookings\/([^/]+)$/);
    if (restBookingMatch && (method === 'PATCH' || method === 'DELETE')) {
      const targetId = restBookingMatch[1];
      if (method === 'DELETE') {
        const body = await req.json().catch(() => ({}));
        const reason = String(body?.reason || url.searchParams.get('reason') || 'Cancelled by customer').trim();
        const res = await mutateDb((db) => {
          const user = getAuthUser(req, db);
          if (!user) return { abort: true, status: 401, message: 'Authentication required' };
          const booking = db.bookings.find((b) => b._id === targetId);
          if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
          if (booking.homeownerId !== user._id && user.role !== 'admin') {
            return { abort: true, status: 403, message: 'Only the booking owner can cancel/delete this booking.' };
          }
          if (!['REQUESTED', 'ASSIGNED', 'ARRIVED'].includes(booking.status)) {
            return {
              abort: true,
              status: 400,
              message: `Cannot cancel or delete booking once status is ${booking.status}.`,
            };
          }
          const now = new Date().toISOString();
          booking.status = 'CANCELLED';
          booking.paymentStatus = 'REFUNDED';
          booking.cancelledAt = now;
          booking.cancellationReason = reason;
          booking.liveLocationConsent = false;
          booking.locationSharingActive = false;
          booking.userLiveLocation = null;
          booking.otpHash = null;
          booking.otpPlainForOwner = null;
          booking.otpInvalidated = true;
          booking.timeline.push({
            label: `Cancelled (${reason}) — escrow refunded & location sharing stopped`,
            at: now,
          });
          return { booking: populateBooking(booking, db, user) };
        });
        if (res.abort) return json({ message: res.message }, res.status);
        return json({ deleted: true, booking: res.booking });
      }

      const body = await req.json().catch(() => ({}));
      const STATUS_ALIASES = {
        CONFIRMED: 'REQUESTED',
        REQUESTED: 'REQUESTED',
        ASSIGNED: 'ASSIGNED',
        ARRIVED: 'ARRIVED',
        IN_PROGRESS: 'IN_PROGRESS',
        'IN PROGRESS': 'IN_PROGRESS',
        COMPLETED: 'COMPLETED',
        CANCELLED: 'CANCELLED',
      };
      const PAYMENT_ALIASES = {
        ONLINE_QR: 'ONLINE_QR',
        'ONLINE QR': 'ONLINE_QR',
        CASH: 'CASH',
      };
      const rawStatus = body?.status ? String(body.status).trim().toUpperCase() : '';
      const nextStatus = rawStatus ? STATUS_ALIASES[rawStatus] : '';
      if (rawStatus && !nextStatus) {
        return json({ message: `Invalid booking status "${body.status}".` }, 400);
      }
      const res = await mutateDb(async (db) => {
        const user = getAuthUser(req, db);
        if (!user) return { abort: true, status: 401, message: 'Authentication required' };
        const booking = db.bookings.find((b) => b._id === targetId);
        if (!booking) return { abort: true, status: 404, message: 'Booking not found' };
        const isOwner = booking.homeownerId === user._id;
        const isTech = user.role === 'technician';
        const isAssignedTech = booking.technicianId === user._id;
        const isAdmin = user.role === 'admin';
        const now = new Date().toISOString();

        if (nextStatus === 'ASSIGNED' || (!nextStatus && body?.technicianId)) {
          if (!isTech && !isAdmin) return { abort: true, status: 403, message: 'Technicians or admin only.' };
          booking.technicianId = body?.technicianId || user._id;
          booking.status = 'ASSIGNED';
          booking.locationSharingActive = Boolean(booking.liveLocationConsent);
          booking.timeline.push({ label: `Assigned to ${body?.technicianName || user.name}`, at: now });
          return { booking: populateBooking(booking, db, user) };
        }
        if (nextStatus === 'ARRIVED') {
          if (!isAssignedTech && !isAdmin) return { abort: true, status: 403, message: 'Assigned worker only.' };
          booking.status = 'ARRIVED';
          booking.timeline.push({ label: 'Technician arrived at customer location', at: now });
          return { booking: populateBooking(booking, db, user) };
        }
        if (nextStatus === 'IN_PROGRESS') {
          if (!isAssignedTech && !isAdmin) return { abort: true, status: 403, message: 'Assigned worker only.' };
          if (!['ASSIGNED', 'ARRIVED'].includes(booking.status)) {
            return { abort: true, status: 400, message: `Cannot transition to In Progress from ${booking.status}.` };
          }
          if (booking.otpInvalidated || !booking.otpHash) {
            return { abort: true, status: 400, message: 'OTP already verified or invalidated.' };
          }
          const otp = String(body?.otp || '').trim();
          if (!/^\d{4}$/.test(otp)) {
            return { abort: true, status: 400, message: 'Valid 4-digit Start OTP is required.' };
          }
          if ((booking.otpAttempts || 0) >= 3) {
            return { abort: true, status: 429, message: 'Maximum OTP attempts (3) reached.' };
          }
          const ok = await bcrypt.compare(otp, booking.otpHash);
          if (!ok) {
            booking.otpAttempts = (booking.otpAttempts || 0) + 1;
            return { abort: true, status: 400, message: 'Incorrect 4-digit Start OTP.' };
          }
          booking.otpVerified = true;
          booking.otpVerifiedAt = now;
          booking.otpInvalidated = true;
          booking.otpHash = null;
          booking.otpPlainForOwner = null;
          booking.status = 'IN_PROGRESS';
          booking.timeline.push({ label: 'Customer 4-digit Start OTP verified — work is now In Progress', at: now });
          return { booking: populateBooking(booking, db, user) };
        }
        if (nextStatus === 'COMPLETED') {
          if (!isAssignedTech && !isAdmin) return { abort: true, status: 403, message: 'Assigned worker only.' };
          if (booking.status !== 'IN_PROGRESS') {
            return { abort: true, status: 400, message: `Cannot complete from ${booking.status}.` };
          }
          const rawPay = String(body?.paymentMethod || '').trim().toUpperCase();
          const paymentMethod = PAYMENT_ALIASES[rawPay];
          if (!paymentMethod) {
            return { abort: true, status: 400, message: 'Valid paymentMethod ("Online QR" or "Cash") is required.' };
          }
          booking.status = 'COMPLETED';
          booking.completedAt = now;
          booking.paymentMethod = paymentMethod;
          booking.paymentStatus = paymentMethod === 'ONLINE_QR' ? 'PAID_ONLINE_QR' : 'PAID_CASH';
          booking.otpPlainForOwner = null;
          booking.otpHash = null;
          booking.otpInvalidated = true;
          booking.liveLocationConsent = false;
          booking.locationSharingActive = false;
          booking.userLiveLocation = null;
          booking.timeline.push({ label: `Work finished — ₹${booking.totalAmount} settled (${paymentMethod})`, at: now });
          const tech = db.users.find((u) => u._id === booking.technicianId);
          if (tech) tech.completedJobsCount = (tech.completedJobsCount || 0) + 1;
          return { booking: populateBooking(booking, db, user) };
        }
        if (nextStatus === 'CANCELLED') {
          if (!isOwner && !isAdmin) return { abort: true, status: 403, message: 'Booking owner only.' };
          const reason = String(body?.reason || body?.cancellationReason || 'Cancelled by customer').trim();
          booking.status = 'CANCELLED';
          booking.paymentStatus = 'REFUNDED';
          booking.cancelledAt = now;
          booking.cancellationReason = reason;
          booking.liveLocationConsent = false;
          booking.locationSharingActive = false;
          booking.userLiveLocation = null;
          booking.otpPlainForOwner = null;
          booking.otpHash = null;
          booking.otpInvalidated = true;
          booking.timeline.push({ label: `Cancelled (${reason})`, at: now });
          return { booking: populateBooking(booking, db, user) };
        }
        return { abort: true, status: 400, message: 'No supported booking update fields provided.' };
      });
      if (res.abort) return json({ message: res.message }, res.status);
      return json({ booking: res.booking });
    }

    return json({ message: `Route not found: ${method} ${pathname}` }, 404);
  } catch (err) {
    console.error('[Netlify API Error]', err);
    return json({ message: err.message || 'Internal server error' }, 500);
  }
};

export const config = {
  path: ['/api/*', '/uploads/*'],
};
