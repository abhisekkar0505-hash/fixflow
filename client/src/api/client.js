const TOKEN_KEY = 'fixflow_jwt_token';
const SYNC_STORAGE_KEY = 'fixflow_cross_tab_sync';
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function emitCrossTabSync(type = 'BOOKING_SYNC', payload = {}) {
  const envelope = {
    type,
    payload,
    ts: Date.now(),
    nonce: Math.random().toString(36).slice(2),
  };
  try {
    localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(envelope));
  } catch {
    // ignore storage quota errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('fixflow_sync');
      ch.postMessage(envelope);
      ch.close();
    }
  } catch {
    // ignore unsupported BroadcastChannel
  }
}

export function subscribeCrossTabSync(onSync) {
  const handleStorage = (e) => {
    if (e.key === SYNC_STORAGE_KEY && e.newValue) {
      try {
        onSync(JSON.parse(e.newValue));
      } catch {
        // ignore parse error
      }
    }
  };
  window.addEventListener('storage', handleStorage);

  let ch = null;
  if (typeof BroadcastChannel !== 'undefined') {
    ch = new BroadcastChannel('fixflow_sync');
    ch.onmessage = (e) => {
      if (e?.data) onSync(e.data);
    };
  }

  return () => {
    window.removeEventListener('storage', handleStorage);
    if (ch) ch.close();
  };
}

export async function apiRequest(path, { method = 'GET', body, isFormData = false } = {}) {
  const token = getStoredToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const targetUrl = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const res = await fetch(targetUrl, {
    method,
    headers,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function haversineMetersClient(coordsA, coordsB) {
  if (!Array.isArray(coordsA) || !Array.isArray(coordsB) || coordsA.length < 2 || coordsB.length < 2) {
    return null;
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

export function estimateEtaMins(distanceMeters) {
  if (!Number.isFinite(distanceMeters)) return 25;
  return Math.max(8, Math.round(distanceMeters / 380) + 6);
}

export const JAIPUR_NEIGHBORHOODS = [
  { label: 'B-42, Malviya Nagar, Jaipur', lat: 26.8549, lng: 75.824 },
  { label: '18, Vaishali Nagar, Jaipur', lat: 26.9114, lng: 75.7441 },
  { label: 'C-Scheme, Ashok Marg, Jaipur', lat: 26.9124, lng: 75.7873 },
  { label: 'Bapu Nagar, Tonk Road, Jaipur', lat: 26.885, lng: 75.798 },
  { label: 'Mansarovar Sector 5, Jaipur', lat: 26.8518, lng: 75.7689 },
];

export const DEPARTMENTS_CATALOG = [
  {
    slug: 'plumbing',
    path: '/departments/plumbing',
    tradeRole: 'PLUMBING',
    name: 'Plumbing & Pipe Repairs',
    shortName: 'Plumbing',
    tagline: 'Leaking taps, flush tanks, mixer cartridges & drain traps',
    accent: 'from-sky-500/15 to-teal-500/10',
  },
  {
    slug: 'electrical',
    path: '/departments/electrical',
    tradeRole: 'ELECTRICAL',
    name: 'Electrical & Wiring',
    shortName: 'Electrical',
    tagline: 'Switches, power sockets, MCB breakers, ceiling fans & LEDs',
    accent: 'from-amber-500/15 to-orange-500/10',
  },
  {
    slug: 'appliances',
    path: '/departments/appliances',
    tradeRole: 'APPLIANCE_HVAC',
    name: 'AC & Home Appliances',
    shortName: 'Appliances',
    tagline: 'AC foam jet clean, gas refill, washing machine & RO service',
    accent: 'from-emerald-500/15 to-cyan-500/10',
  },
  {
    slug: 'cleaning',
    path: '/departments/cleaning',
    tradeRole: 'CLEANING',
    name: 'Deep Home Cleaning',
    shortName: 'Cleaning',
    tagline: 'Kitchen chimney degreasing, bathroom descaling & steam sanitization',
    accent: 'from-teal-500/15 to-lime-500/10',
  },
  {
    slug: 'carpentry',
    path: '/departments/carpentry',
    tradeRole: 'CARPENTRY',
    name: 'Carpentry & Hardware',
    shortName: 'Carpentry',
    tagline: 'Door locks, hydraulic cabinet hinges, drawers & curtain rods',
    accent: 'from-orange-500/15 to-amber-500/10',
  },
];

export const TRADE_META = {
  PLUMBING: {
    label: 'Plumber',
    short: 'Plumbing',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
    accentBg: 'from-sky-500/15 to-teal-500/10',
  },
  ELECTRICAL: {
    label: 'Electrician',
    short: 'Electrical',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    accentBg: 'from-amber-500/15 to-orange-500/10',
  },
  APPLIANCE_HVAC: {
    label: 'AC & Appliance',
    short: 'AC & Appliance',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    accentBg: 'from-emerald-500/15 to-cyan-500/10',
  },
  CLEANING: {
    label: 'Deep Cleaning',
    short: 'Cleaning',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    accentBg: 'from-teal-500/15 to-lime-500/10',
  },
  CARPENTRY: {
    label: 'Carpenter',
    short: 'Carpentry',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    accentBg: 'from-orange-500/15 to-amber-500/10',
  },
};

export const STATUS_META = {
  REQUESTED: { label: 'Booking Confirmed • Matching Worker', color: 'bg-amber-100 text-amber-900 border-amber-200' },
  ASSIGNED: { label: 'Worker Assigned', color: 'bg-sky-100 text-sky-900 border-sky-200' },
  ARRIVED: { label: 'On the Way / At Doorstep', color: 'bg-indigo-100 text-indigo-900 border-indigo-200' },
  IN_PROGRESS: { label: 'In Progress (OTP Verified)', color: 'bg-pine-100 text-pine-700 border-pine-500/30' },
  ADDON_PENDING: { label: 'Extra Work Approval Needed', color: 'bg-orange-100 text-orange-900 border-orange-300' },
  OTP_DISPUTE_HOLD: { label: 'Dispute Frozen — Manager Audit', color: 'bg-rose-100 text-rose-900 border-rose-300' },
  COMPLETED: { label: 'Completed & Settled', color: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
  CANCELLED: { label: 'Cancelled', color: 'bg-slate-100 text-slate-700 border-slate-200' },
};

/**
 * Generates a realistic timestamped JPEG snapshot File for quick laptop testing
 * of Before/After photo uploads without needing local image files on disk.
 */
export function createDemoSnapshotFile(labelText, accentHex = '#0D7A62') {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 520;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#F3F1EB';
    ctx.fillRect(0, 0, 800, 520);

    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 800, 90);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(`FixFlow Geotagged Proof — ${labelText}`, 32, 55);

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 4;
    ctx.strokeRect(36, 120, 728, 300);

    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(labelText.toUpperCase(), 64, 210);

    ctx.fillStyle = '#475569';
    ctx.font = '22px sans-serif';
    ctx.fillText(`Timestamp: ${new Date().toLocaleString('en-IN')}`, 64, 265);
    ctx.fillText('Location: Jaipur, Rajasthan (Verified GPS Stamp)', 64, 305);
    ctx.fillText('Uploaded via FixFlow Field Verification Camera', 64, 345);

    ctx.fillStyle = '#0F172A';
    ctx.font = '18px monospace';
    ctx.fillText('FIXFLOW-ESCROW-EVIDENCE-OK', 36, 470);

    canvas.toBlob(
      (blob) => {
        const file = new File([blob], `${labelText.toLowerCase().replace(/\s+/g, '-')}.jpg`, {
          type: 'image/jpeg',
        });
        resolve(file);
      },
      'image/jpeg',
      0.9
    );
  });
}
