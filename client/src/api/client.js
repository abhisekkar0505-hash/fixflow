const TOKEN_KEY = 'fixflow_jwt_token';
export const API_BASE = '';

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

export async function apiRequest(path, { method = 'GET', body, isFormData = false } = {}) {
  const token = getStoredToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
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

export const JAIPUR_NEIGHBORHOODS = [
  { label: 'B-42, Malviya Nagar, Jaipur', lat: 26.8549, lng: 75.824 },
  { label: '18, Vaishali Nagar, Jaipur', lat: 26.9114, lng: 75.7441 },
  { label: 'C-Scheme, Ashok Marg, Jaipur', lat: 26.9124, lng: 75.7873 },
  { label: 'Bapu Nagar, Tonk Road, Jaipur', lat: 26.885, lng: 75.798 },
  { label: 'Mansarovar Sector 5, Jaipur', lat: 26.8518, lng: 75.7689 },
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
  CARPENTRY: {
    label: 'Carpenter',
    short: 'Carpentry',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    accentBg: 'from-orange-500/15 to-amber-500/10',
  },
};

export const STATUS_META = {
  REQUESTED: { label: 'Searching Nearby Workers', color: 'bg-amber-100 text-amber-900 border-amber-200' },
  ASSIGNED: { label: 'Worker En Route', color: 'bg-sky-100 text-sky-900 border-sky-200' },
  ARRIVED: { label: 'Worker at Doorstep', color: 'bg-indigo-100 text-indigo-900 border-indigo-200' },
  IN_PROGRESS: { label: 'Repair In Progress', color: 'bg-pine-100 text-pine-700 border-pine-500/30' },
  ADDON_PENDING: { label: 'Spare Part Approval Needed', color: 'bg-orange-100 text-orange-900 border-orange-300' },
  OTP_DISPUTE_HOLD: { label: 'Dispute Frozen — Manager Audit', color: 'bg-rose-100 text-rose-900 border-rose-300' },
  COMPLETED: { label: 'Completed & Paid', color: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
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
