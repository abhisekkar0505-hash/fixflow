import React, { useState, useEffect } from 'react';
import { X, UserPlus, LogIn, MapPin, LocateFixed } from 'lucide-react';
import { apiRequest, JAIPUR_NEIGHBORHOODS } from '../api/client';
import { reverseGeocodeEnglish } from '../utils/locationUtils';

export default function AuthModal({
  open,
  defaultMode = 'login',
  defaultRole = 'homeowner',
  onClose,
  onAuthSuccess,
}) {
  const [mode, setMode] = useState(defaultMode); // 'login' | 'register'
  const [role, setRole] = useState(defaultRole);
  const [tradeRole, setTradeRole] = useState('PLUMBING');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('+91 98290 ');
  const [selectedLocIdx, setSelectedLocIdx] = useState(0);
  const [liveCoords, setLiveCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const [kycDocumentNote, setKycDocumentNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setMode(defaultMode);
      setRole(defaultRole);
      setError('');
    }
  }, [open, defaultMode, defaultRole]);

  if (!open) return null;

  function detectGps() {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation not supported.');
      return;
    }
    setGpsStatus('Detecting GPS...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setLiveCoords({ lat, lng });
        const parsed = await reverseGeocodeEnglish(lat, lng);
        setGpsStatus(`Location Confirmed: ${parsed.summary}`);
      },
      () => setGpsStatus('GPS permission denied — using selected area.'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const loc = JAIPUR_NEIGHBORHOODS[selectedLocIdx] || JAIPUR_NEIGHBORHOODS[0];
      const lat = liveCoords ? liveCoords.lat : loc.lat;
      const lng = liveCoords ? liveCoords.lng : loc.lng;
      const addressLabel = liveCoords ? `Live GPS (${lat}, ${lng})` : loc.label;
      if (mode === 'login') {
        const res = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        onAuthSuccess(res);
        onClose();
      } else {
        const res = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: {
            name,
            email,
            password,
            phone,
            role,
            tradeRole: role === 'technician' ? tradeRole : 'NONE',
            addressLabel,
            lat,
            lng,
            kycDocumentNote,
          },
        });
        onAuthSuccess(res);
        onClose();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#EEECE6] pb-3">
          <div>
            <h2 className="text-xl font-extrabold text-ink">
              {mode === 'login' ? 'Sign In to FixFlow' : 'Create Real FixFlow Account'}
            </h2>
            <p className="text-xs text-slate-500">
              All accounts & KYC approvals are saved permanently in MongoDB
            </p>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-[#F3F1EB] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
              mode === 'login' ? 'bg-white text-ink shadow-sm' : 'text-slate-600'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" /> Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
              mode === 'register' ? 'bg-white text-ink shadow-sm' : 'text-slate-600'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" /> Register New User / Worker
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === 'register' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Account Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRole('homeowner')}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                      role === 'homeowner'
                        ? 'border-pine-600 bg-pine-50 text-pine-700'
                        : 'border-[#E3E0D8] text-slate-600'
                    }`}
                  >
                    🏠 Homeowner
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('technician')}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                      role === 'technician'
                        ? 'border-pine-600 bg-pine-50 text-pine-700'
                        : 'border-[#E3E0D8] text-slate-600'
                    }`}
                  >
                    🛠️ Repair Worker (KYC)
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Homeowner Name"
                  className="w-full rounded-xl border border-[#E3E0D8] px-3 py-2 text-sm focus:border-pine-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Phone Number</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98290 55443"
                  className="w-full rounded-xl border border-[#E3E0D8] px-3 py-2 text-sm focus:border-pine-600 focus:outline-none"
                />
              </div>

              {role === 'technician' && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Strict Trade Specialization
                    </label>
                    <select
                      value={tradeRole}
                      onChange={(e) => setTradeRole(e.target.value)}
                      className="w-full rounded-xl border border-[#E3E0D8] bg-white px-3 py-2 text-sm focus:border-pine-600 focus:outline-none"
                    >
                      <option value="PLUMBING">Plumber (Taps, Drains, Flush Tanks)</option>
                      <option value="ELECTRICAL">Electrician (Switches, MCB, Fans)</option>
                      <option value="APPLIANCE_HVAC">AC & Appliance Repairer (AC, Washer, RO)</option>
                      <option value="CLEANING">Deep Cleaning Specialist (Kitchen, Bath, Steam)</option>
                      <option value="CARPENTRY">Carpenter (Locks, Hinges, Curtains)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      KYC Document / Trade License Note
                    </label>
                    <input
                      value={kycDocumentNote}
                      onChange={(e) => setKycDocumentNote(e.target.value)}
                      placeholder="e.g., Aadhaar + ITI Trade Certificate #RJ-901"
                      className="w-full rounded-xl border border-[#E3E0D8] px-3 py-2 text-sm focus:border-pine-600 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="flex items-center gap-1 text-xs font-bold text-slate-700">
                    <MapPin className="h-3.5 w-3.5 text-pine-600" /> Base Location
                  </label>
                  <button
                    type="button"
                    onClick={detectGps}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-pine-700 hover:underline"
                  >
                    <LocateFixed className="h-3 w-3" /> Use Live GPS
                  </button>
                </div>
                <select
                  value={selectedLocIdx}
                  onChange={(e) => {
                    setSelectedLocIdx(Number(e.target.value));
                    setLiveCoords(null);
                    setGpsStatus('');
                  }}
                  className="w-full rounded-xl border border-[#E3E0D8] bg-white px-3 py-2 text-sm focus:border-pine-600 focus:outline-none"
                >
                  {JAIPUR_NEIGHBORHOODS.map((n, idx) => (
                    <option key={n.label} value={idx}>
                      {n.label}
                    </option>
                  ))}
                </select>
                {gpsStatus && <p className="mt-1 text-[11px] font-bold text-pine-700">{gpsStatus}</p>}
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g., homeowner@fixflow.in"
              className="w-full rounded-xl border border-[#E3E0D8] px-3 py-2 text-sm focus:border-pine-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Seed demo password: password123"
              className="w-full rounded-xl border border-[#E3E0D8] px-3 py-2 text-sm focus:border-pine-600 focus:outline-none"
            />
          </div>

          {mode === 'login' && (
            <p className="rounded-xl bg-[#F7F6F2] px-3 py-2 text-[11px] text-slate-600">
              Sample accounts (password: <span className="font-mono font-bold">password123</span>):{' '}
              <span className="font-semibold">homeowner2@fixflow.in</span> (Customer),{' '}
              <span className="font-semibold">appliance@fixflow.in</span> (AC Tech),{' '}
              <span className="font-semibold">carpenter@fixflow.in</span> (Pending KYC)
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-pine-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In'
              : role === 'technician'
              ? 'Register Worker (Submit for Admin KYC)'
              : 'Create Customer Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
