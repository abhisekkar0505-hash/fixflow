import React, { useEffect, useState } from 'react';
import { MapPin, LocateFixed, CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import { apiRequest, JAIPUR_NEIGHBORHOODS } from '../api/client';

const AREA_PRESETS = [
  ...JAIPUR_NEIGHBORHOODS,
  { label: 'Connaught Place, New Delhi (Out-of-Range >250km)', lat: 28.6315, lng: 77.2167 },
];

export default function LocationSelectorBar({ user, onUserUpdated, onLocationSaved, notify, title }) {
  const [updating, setUpdating] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('checking'); // 'checking' | 'granted' | 'prompt' | 'denied' | 'unsupported'
  const [manualAddress, setManualAddress] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);

  const coords = user?.location?.coordinates || [75.7873, 26.9124];

  useEffect(() => {
    if (!navigator?.geolocation) {
      setGpsStatus('unsupported');
      return;
    }
    let mounted = true;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((result) => {
          if (!mounted) return;
          setGpsStatus(result.state);
          result.onchange = () => {
            if (mounted) setGpsStatus(result.state);
          };
        })
        .catch(() => {
          if (mounted) setGpsStatus('prompt');
        });
    } else {
      setGpsStatus('prompt');
    }
    return () => {
      mounted = false;
    };
  }, []);

  async function saveLocation(lat, lng, addressLabel) {
    setUpdating(true);
    try {
      const res = await apiRequest('/api/auth/location', {
        method: 'PATCH',
        body: { lat, lng, addressLabel },
      });
      onUserUpdated?.(res.user);
      await onLocationSaved?.(res.user);
      notify?.(`Location confirmed: ${addressLabel}`);
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setUpdating(false);
    }
  }

  function handleUseLiveGps() {
    if (!navigator.geolocation) {
      setGpsStatus('unsupported');
      setShowManualInput(true);
      notify?.('Geolocation is not supported in this browser. Enter your address manually below.', 'error');
      return;
    }
    setUpdating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsStatus('granted');
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        saveLocation(lat, lng, `GPS Location (${lat}, ${lng})`);
      },
      (err) => {
        setUpdating(false);
        if (err.code === 1) {
          setGpsStatus('denied');
          setShowManualInput(true);
          notify?.('Location permission denied. Enable browser GPS or enter your manual address.', 'warning');
        } else {
          notify?.(`GPS signal unavailable (${err.message}). Select an area or enter address manually.`, 'warning');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  function handleSaveManualAddress(e) {
    e.preventDefault();
    const cleaned = manualAddress.trim();
    if (cleaned.length < 4) {
      notify?.('Please enter a valid street/area address (at least 4 characters).', 'error');
      return;
    }
    saveLocation(coords[1], coords[0], cleaned);
    setManualAddress('');
    setShowManualInput(false);
  }

  const badge =
    gpsStatus === 'granted' ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
        <CheckCircle2 className="h-3 w-3" /> GPS Permission: Enabled
      </span>
    ) : gpsStatus === 'denied' || gpsStatus === 'unsupported' ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-800">
        <ShieldAlert className="h-3 w-3" /> {gpsStatus === 'denied' ? 'GPS Permission: Denied' : 'GPS Unavailable'}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-800">
        <AlertTriangle className="h-3 w-3" /> GPS Permission: Prompt Required
      </span>
    );

  return (
    <div className="space-y-2.5 rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pine-50 text-pine-700">
            <MapPin className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-extrabold text-ink">
                {title || (user?.role === 'technician' ? 'Your Live Worker Location' : 'Your Live Service Location')}
              </p>
              {badge}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-600">
              <strong>{user?.addressLabel || 'Location not set'}</strong>{' '}
              <span className="font-mono text-[10px] text-slate-400">
                ({coords[1]?.toFixed(4)}, {coords[0]?.toFixed(4)})
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            disabled={updating}
            value=""
            onChange={(e) => {
              const idx = Number(e.target.value);
              if (Number.isNaN(idx)) return;
              const chosen = AREA_PRESETS[idx];
              if (chosen) saveLocation(chosen.lat, chosen.lng, chosen.label);
            }}
            className="rounded-xl border border-[#DFDCD4] bg-white px-3 py-1.5 text-xs font-semibold text-ink focus:border-pine-600 focus:outline-none"
          >
            <option value="">Manual Area Fallback...</option>
            {AREA_PRESETS.map((p, idx) => (
              <option key={p.label} value={idx}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowManualInput((prev) => !prev)}
            className="rounded-xl border border-[#DFDCD4] bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
          >
            {showManualInput ? 'Hide Address Box' : 'Enter Address'}
          </button>

          <button
            type="button"
            onClick={handleUseLiveGps}
            disabled={updating}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
          >
            {updating ? (
              <span>Detecting GPS...</span>
            ) : (
              <>
                <LocateFixed className="h-3.5 w-3.5" />
                <span>Detect My Live GPS</span>
              </>
            )}
          </button>

          <span className="hidden items-center gap-1 text-[11px] font-bold text-pine-700 xl:inline-flex">
            <CheckCircle2 className="h-3.5 w-3.5" /> 15 km Radius Guard Active
          </span>
        </div>
      </div>

      {showManualInput && (
        <form onSubmit={handleSaveManualAddress} className="flex flex-wrap items-center gap-2 border-t border-[#EAE7DF] pt-2.5">
          <input
            type="text"
            value={manualAddress}
            onChange={(e) => setManualAddress(e.target.value)}
            placeholder="Type your exact house/apartment & street address (manual fallback)..."
            className="min-w-[240px] flex-1 rounded-xl border border-[#DFDCD4] bg-white px-3 py-1.5 text-xs text-ink focus:border-pine-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={updating}
            className="rounded-xl bg-ink px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            Confirm Manual Address
          </button>
        </form>
      )}
    </div>
  );
}
