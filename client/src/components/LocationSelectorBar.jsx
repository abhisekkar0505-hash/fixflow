import React, { useState } from 'react';
import { MapPin, LocateFixed, CheckCircle2 } from 'lucide-react';
import { apiRequest, JAIPUR_NEIGHBORHOODS } from '../api/client';

const AREA_PRESETS = [
  ...JAIPUR_NEIGHBORHOODS,
  { label: 'Connaught Place, New Delhi (Out-of-Range >250km Test)', lat: 28.6315, lng: 77.2167 },
];

export default function LocationSelectorBar({ user, onUserUpdated, onLocationSaved, notify, title }) {
  const [updating, setUpdating] = useState(false);

  const coords = user?.location?.coordinates || [75.7873, 26.9124];

  async function saveLocation(lat, lng, addressLabel) {
    setUpdating(true);
    try {
      const res = await apiRequest('/api/auth/location', {
        method: 'PATCH',
        body: { lat, lng, addressLabel },
      });
      onUserUpdated?.(res.user);
      await onLocationSaved?.(res.user);
      notify?.(`Location updated to: ${addressLabel}`);
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setUpdating(false);
    }
  }

  function handleUseLiveGps() {
    if (!navigator.geolocation) {
      notify?.('Geolocation is not supported in this browser. Pick an area from the dropdown.', 'error');
      return;
    }
    setUpdating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        saveLocation(lat, lng, `Live GPS (${lat}, ${lng})`);
      },
      (err) => {
        setUpdating(false);
        notify?.(`Could not get browser GPS (${err.message}). Choose an area manually.`, 'warning');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] px-4 py-3">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pine-50 text-pine-700">
          <MapPin className="h-4 w-4" />
        </div>
        <div>
          <p className="text-xs font-extrabold text-ink">
            {title || (user?.role === 'technician' ? 'Your Live Worker Location' : 'Your Live Service Location')}
          </p>
          <p className="text-[11px] text-slate-600">
            <strong>{user?.addressLabel || 'Jaipur'}</strong>{' '}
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
          <option value="">Change Area / Test Proximity...</option>
          {AREA_PRESETS.map((p, idx) => (
            <option key={p.label} value={idx}>
              {p.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleUseLiveGps}
          disabled={updating}
          className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
        >
          {updating ? (
            <span>Updating...</span>
          ) : (
            <>
              <LocateFixed className="h-3.5 w-3.5" />
              <span>Use My Live GPS</span>
            </>
          )}
        </button>

        <span className="hidden items-center gap-1 text-[11px] font-bold text-pine-700 md:inline-flex">
          <CheckCircle2 className="h-3.5 w-3.5" /> 15 km Radius Guard Active
        </span>
      </div>
    </div>
  );
}
