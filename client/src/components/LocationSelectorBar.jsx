import React, { useEffect, useState } from 'react';
import { MapPin, LocateFixed, CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../api/client';
import { reverseGeocodeEnglish } from '../utils/locationUtils';

export default function LocationSelectorBar({
  user,
  userLocation = null,
  onUserUpdated,
  onUserLocationChanged,
  onLocationSaved,
  notify,
  title,
}) {
  const [updating, setUpdating] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('checking'); // 'checking' | 'granted' | 'prompt' | 'denied' | 'unsupported'
  const [manualAddress, setManualAddress] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);

  const isWorker = user?.role === 'technician';
  const displayedAddress = isWorker
    ? user?.addressLabel || 'No worker location shared yet'
    : userLocation?.englishAddress || 'No location shared yet';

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

  async function saveLocation(lat, lng, englishAddress, source = 'gps') {
    setUpdating(true);
    try {
      const nextLoc = {
        englishAddress,
        lat: Number.isFinite(Number(lat)) ? Number(lat) : null,
        lng: Number.isFinite(Number(lng)) ? Number(lng) : null,
        source,
      };
      if (!isWorker) {
        onUserLocationChanged?.(nextLoc);
      }
      if (user && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
        const res = await apiRequest('/api/auth/location', {
          method: 'PATCH',
          body: { lat, lng, addressLabel: englishAddress },
        });
        onUserUpdated?.(res.user);
        await onLocationSaved?.(res.user);
      }
      notify?.(`You have shared your current location: ${englishAddress}`);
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
      notify?.('Geolocation is unavailable. Turn on device GPS or enter your English address below.', 'error');
      return;
    }
    setUpdating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsStatus('granted');
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const parsed = await reverseGeocodeEnglish(lat, lng);
        await saveLocation(lat, lng, parsed.summary, 'gps');
      },
      (err) => {
        setUpdating(false);
        if (err.code === 1) {
          setGpsStatus('denied');
          setShowManualInput(true);
          notify?.(
            'Location permission denied. Turn on device GPS and allow location permission in browser settings, or type your English address.',
            'warning'
          );
        } else {
          setShowManualInput(true);
          notify?.('Device Location/GPS signal unavailable. Enable GPS & retry or enter your English address manually.', 'warning');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  function handleSaveManualAddress(e) {
    e.preventDefault();
    const cleaned = manualAddress.trim();
    if (cleaned.length < 4) {
      notify?.('Please enter a valid English street/area address (at least 4 characters).', 'error');
      return;
    }
    saveLocation(null, null, cleaned, 'manual');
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
        <ShieldAlert className="h-3 w-3" /> {gpsStatus === 'denied' ? 'GPS Permission: Blocked' : 'GPS Unavailable'}
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-800">
        <AlertTriangle className="h-3 w-3" /> Share Only When Needed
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
                {title || (isWorker ? 'Your Service Area (English)' : 'Your Service Address')}
              </p>
              {badge}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-700">
              <strong>{displayedAddress}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowManualInput((prev) => !prev)}
            className="rounded-xl border border-[#DFDCD4] bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
          >
            {showManualInput ? 'Hide Address Box' : 'Enter English Address'}
          </button>

          <button
            type="button"
            onClick={handleUseLiveGps}
            disabled={updating}
            className="inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
          >
            {updating ? (
              <span>Fetching Address...</span>
            ) : (
              <>
                <LocateFixed className="h-3.5 w-3.5" />
                <span>Share Current Location</span>
              </>
            )}
          </button>
        </div>
      </div>

      {showManualInput && (
        <form onSubmit={handleSaveManualAddress} className="flex flex-wrap items-center gap-2 border-t border-[#EAE7DF] pt-2.5">
          <input
            type="text"
            value={manualAddress}
            onChange={(e) => setManualAddress(e.target.value)}
            placeholder="Type your exact house/apartment, street & city in English..."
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
