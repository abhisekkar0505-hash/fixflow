const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ServiceCatalog = require('../models/ServiceCatalog');
const Booking = require('../models/Booking');

const SERVICES_SEED = [
  // 1. PLUMBING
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

  // 2. ELECTRICAL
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

  // 3. APPLIANCE_HVAC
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

  // 4. CARPENTRY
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

  // 5. DEEP HOME CLEANING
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

async function runSeed({ silent = false } = {}) {
  const log = (...args) => {
    if (!silent) console.log(...args);
  };

  // Clear existing data
  await Promise.all([
    Booking.deleteMany({}),
    ServiceCatalog.deleteMany({}),
    User.deleteMany({}),
  ]);

  // Remove non-essential uploaded test images during reset
  const uploadsDir = path.join(__dirname, '..', 'uploads');
  if (fs.existsSync(uploadsDir)) {
    for (const file of fs.readdirSync(uploadsDir)) {
      if (file.startsWith('fixflow-')) {
        try {
          fs.unlinkSync(path.join(uploadsDir, file));
        } catch {
          // ignore file unlink errors
        }
      }
    }
  }

  // Create Users (using User.create so bcrypt pre-save hashes password)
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

  const homeownerStd = await User.create({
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

  const plumber = await User.create({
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

  const electrician = await User.create({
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

  const cleaningTech = await User.create({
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

  const carpenter = await User.create({
    name: 'Carpenter',
    email: 'carpenter@fixflow.in',
    password: 'password123',
    phone: '+91 98290 11004',
    role: 'technician',
    tradeRole: 'CARPENTRY',
    isVerified: false, // Pending Admin KYC approval!
    isOnline: true,
    ratingAverage: 4.8,
    ratingCount: 0,
    completedJobsCount: 0,
    addressLabel: 'Sodala Metro Pillar 92, Jaipur',
    kycDocumentNote: 'Aadhaar + Jaipur Woodcraft Guild ID #RJ-4418',
    location: { type: 'Point', coordinates: [75.7873, 26.9124] },
  });

  const createdServices = await ServiceCatalog.insertMany(SERVICES_SEED);

  // Create 1 realistic completed historical repair for Homeowner Preventive Pro Log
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
      { label: 'AC & Appliance Repairer accepted job', at: new Date(Date.now() - 86400000 * 3 + 120000) },
      { label: 'Verified completion via 4-digit Secret Code', at: new Date(Date.now() - 86400000 * 3 + 3600000) },
    ],
  });

  log('[Seed] Jaipur FixFlow dataset initialized:');
  log(`  - Manager: ${admin.email}`);
  log(`  - Homeowners: ${homeownerPro.email} (Preventive Pro), ${homeownerStd.email}`);
  log(`  - Workers: ${plumber.email}, ${electrician.email}, ${applianceTech.email}, ${carpenter.email} (Pending KYC)`);
  log(`  - Services: ${createdServices.length} standardized services across 4 trades`);

  return {
    usersCount: 7,
    servicesCount: createdServices.length,
  };
}

module.exports = { runSeed, SERVICES_SEED };
