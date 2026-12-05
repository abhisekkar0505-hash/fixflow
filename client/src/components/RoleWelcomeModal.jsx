import React, { useState } from 'react';
import { Home, Wrench, MapPin, LocateFixed, ShieldCheck, LogIn } from 'lucide-react';
import { JAIPUR_NEIGHBORHOODS } from '../api/client';
import { reverseGeocodeEnglish } from '../utils/locationUtils';

export default function RoleWelcomeModal({
  open,
  onSelectCustomer,
  onSelectWorker,
  onSelectManager,
  onOpenAuth,
  onClose,
}) {
  const [selectedLocIdx, setSelectedLocIdx] = useState(0);
  const [liveCoords, setLiveCoords] = useState(null);
  const [locLabel, setLocLabel] = useState(JAIPUR_NEIGHBORHOODS[0].label);
  const [workerTradeEmail, setWorkerTradeEmail] = useState('plumber@fixflow.in');
  const [gpsStatus, setGpsStatus] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  function captureGps() {
    if (!navigator.geolocation) {
      setGpsStatus('GPS unsupported in browser; choose an area below.');
      return;
    }
    setGpsStatus('Detecting your GPS...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setLiveCoords({ lat, lng });
        const parsed = await reverseGeocodeEnglish(lat, lng);
        setLocLabel(parsed.summary);
        setGpsStatus(`Confirmed: ${parsed.summary}`);
      },
      () => {
        setGpsStatus('GPS permission denied — using selected area.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  function getChosenLocation() {
    if (liveCoords) {
      return { lat: liveCoords.lat, lng: liveCoords.lng, addressLabel: locLabel };
    }
    const preset = JAIPUR_NEIGHBORHOODS[selectedLocIdx] || JAIPUR_NEIGHBORHOODS[0];
    return { lat: preset.lat, lng: preset.lng, addressLabel: preset.label };
  }

  async function handleChooseCustomer() {
    setBusy(true);
    try {
      await onSelectCustomer(getChosenLocation());
    } finally {
      setBusy(false);
    }
  }

  async function handleChooseWorker() {
    setBusy(true);
    try {
      await onSelectWorker(workerTradeEmail, getChosenLocation());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-[#F7F6F2] p-6 shadow-2xl md:p-8">
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-100 px-3.5 py-1 text-xs font-extrabold text-pine-700">
            <ShieldCheck className="h-4 w-4" /> Welcome to FixFlow
          </span>
          <h2 className="mt-3 text-2xl font-black text-ink md:text-3xl">
            Are you a Customer (User) or a Repair Worker?
          </h2>
          <p className="mt-1.5 text-xs text-slate-600 md:text-sm">
            Choose your role and confirm your location so FixFlow only matches nearby verified workers within 15 km.
          </p>
        </div>

        {/* Location Step */}
        <div className="mt-5 rounded-2xl border border-[#E3E0D8] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
              <MapPin className="h-4 w-4 text-pine-600" />
              <span>Step 1: Confirm Your Location (Prevents Long-Distance Delays)</span>
            </label>
            <button
              type="button"
              onClick={captureGps}
              className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-3 py-1.5 text-xs font-bold text-pine-700 hover:bg-pine-100"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              <span>Use My Live GPS</span>
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-3">
            <select
              value={selectedLocIdx}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setSelectedLocIdx(idx);
                setLiveCoords(null);
                setLocLabel(JAIPUR_NEIGHBORHOODS[idx].label);
                setGpsStatus('');
              }}
              className="flex-1 rounded-xl border border-[#DFDCD4] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-ink"
            >
              {JAIPUR_NEIGHBORHOODS.map((n, idx) => (
                <option key={n.label} value={idx}>
                  {n.label}
                </option>
              ))}
            </select>
            {gpsStatus && (
              <span className="text-xs font-bold text-pine-700">{gpsStatus}</span>
            )}
          </div>
        </div>

        {/* Two Big Role Cards */}
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {/* Customer / User Card */}
          <div className="flex flex-col justify-between rounded-3xl border-2 border-[#E3E0D8] bg-white p-5 shadow-sm transition hover:border-pine-600">
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-pine-50 text-pine-700">
                <Home className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-lg font-extrabold text-ink">I am a Customer (User)</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Browse fixed ₹ prices, check nearby verified workers in your area, pick & book a worker, and pay safely with a 4-digit Secret Code.
              </p>
            </div>
            <div className="mt-5 space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleChooseCustomer}
                className="w-full rounded-2xl bg-pine-600 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
              >
                {busy ? 'Entering...' : 'Continue as Customer (User)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth('homeowner');
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2DFD7] py-2 text-xs font-bold text-slate-700 hover:bg-[#FAF9F6]"
              >
                <LogIn className="h-3.5 w-3.5" /> Sign In / Register Own User Account
              </button>
            </div>
          </div>

          {/* Repair Worker Card */}
          <div className="flex flex-col justify-between rounded-3xl border-2 border-[#E3E0D8] bg-white p-5 shadow-sm transition hover:border-ink">
            <div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                <Wrench className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-lg font-extrabold text-ink">I am a Repair Worker</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Receive live nearby job requests, verify doorstep arrival, upload Before & After photos, and get protected escrow payouts.
              </p>
              <div className="mt-3">
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Select Your Specialist Trade
                </label>
                <select
                  value={workerTradeEmail}
                  onChange={(e) => setWorkerTradeEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#DFDCD4] bg-[#FAF9F6] px-3 py-2 text-xs font-bold text-ink"
                >
                  <option value="plumber@fixflow.in">🔧 Plumber (Verified)</option>
                  <option value="electrician@fixflow.in">⚡ Electrician (Verified)</option>
                  <option value="appliance@fixflow.in">❄️ AC & Appliance Repairer (Verified)</option>
                  <option value="cleaning@fixflow.in">✨ Deep Cleaning Specialist (Verified)</option>
                  <option value="carpenter@fixflow.in">🪚 Carpenter (Pending KYC Demo)</option>
                </select>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleChooseWorker}
                className="w-full rounded-2xl bg-ink py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
              >
                {busy ? 'Entering...' : 'Continue as Repair Worker'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth('technician');
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E2DFD7] py-2 text-xs font-bold text-slate-700 hover:bg-[#FAF9F6]"
              >
                <LogIn className="h-3.5 w-3.5" /> Register New Worker (KYC)
              </button>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E3E0D8] pt-3 text-xs">
          <button
            type="button"
            onClick={onSelectManager}
            className="font-bold text-pine-700 hover:underline"
          >
            🛡️ Open Manager / Admin Evaluator Console →
          </button>
          <button
            type="button"
            onClick={onClose}
            className="font-semibold text-slate-500 hover:text-ink"
          >
            Browse Overview Page First
          </button>
        </div>
      </div>
    </div>
  );
}
