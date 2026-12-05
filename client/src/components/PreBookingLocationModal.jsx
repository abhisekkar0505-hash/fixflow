import React, { useEffect, useState } from 'react';
import {
  MapPin,
  LocateFixed,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  RefreshCw,
  X,
  Edit3,
} from 'lucide-react';
import { reverseGeocodeEnglish } from '../utils/locationUtils';

export default function PreBookingLocationModal({
  open,
  initialLocation = null,
  onClose,
  onConfirmLocation,
}) {
  const [detecting, setDetecting] = useState(false);
  const [permissionState, setPermissionState] = useState('prompt'); // 'prompt' | 'granted' | 'denied' | 'unavailable'
  const [gpsError, setGpsError] = useState('');
  const [manualText, setManualText] = useState(initialLocation?.englishAddress || '');
  const [capturedLocation, setCapturedLocation] = useState(initialLocation);

  useEffect(() => {
    if (!open) return;
    setCapturedLocation(initialLocation);
    setManualText(initialLocation?.englishAddress || '');
    setGpsError('');

    if (!navigator?.geolocation) {
      setPermissionState('unavailable');
      return;
    }

    let active = true;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          if (!active) return;
          setPermissionState(res.state);
          res.onchange = () => {
            if (active) setPermissionState(res.state);
          };
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [open, initialLocation]);

  if (!open) return null;

  async function handleShareCurrentLocation() {
    setGpsError('');
    if (!navigator?.geolocation) {
      setPermissionState('unavailable');
      setGpsError(
        'Location services are unavailable in this browser. Please turn on device GPS or enter your English street address below.'
      );
      return;
    }

    if (navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({ name: 'geolocation' });
        setPermissionState(status.state);
        if (status.state === 'denied') {
          setGpsError(
            'Location permission is currently blocked. Please turn on your device Location/GPS, allow location access for this site in your browser settings, and click "Enable Location & Retry".'
          );
          return;
        }
      } catch {
        // proceed directly to getCurrentPosition
      }
    }

    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setPermissionState('granted');
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const parsed = await reverseGeocodeEnglish(lat, lng);
        const locObj = {
          englishAddress: parsed.summary,
          lat,
          lng,
          source: 'gps',
        };
        setCapturedLocation(locObj);
        setManualText(parsed.summary);
        setDetecting(false);
      },
      (err) => {
        setDetecting(false);
        if (err.code === 1) {
          setPermissionState('denied');
          setGpsError(
            'Location permission was denied. Turn on your device Location/GPS and allow location permission for FixFlow in your browser site settings, then click "Enable Location & Retry" — or type your English address below.'
          );
        } else if (err.code === 2) {
          setPermissionState('unavailable');
          setGpsError(
            'Your device Location/GPS appears to be turned off or unavailable. Please enable GPS in your device settings and click "Enable Location & Retry", or type your English address manually.'
          );
        } else {
          setGpsError(
            'Location request timed out. Ensure device GPS is turned on and try "Enable Location & Retry", or enter your English address below.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  function handleSaveManualAddress(e) {
    e.preventDefault();
    const cleaned = manualText.trim();
    if (cleaned.length < 5) {
      setGpsError('Please enter your complete house/flat, street, and city in English (at least 5 characters).');
      return;
    }
    setGpsError('');
    setCapturedLocation({
      englishAddress: cleaned,
      lat: null,
      lng: null,
      source: 'manual',
    });
  }

  function handleProceed() {
    if (!capturedLocation?.englishAddress) {
      setGpsError('Please share your current location or save your English address before continuing.');
      return;
    }
    onConfirmLocation?.(capturedLocation);
  }

  const isDeniedOrOff = permissionState === 'denied' || permissionState === 'unavailable' || Boolean(gpsError);

  return (
    <div className="fixed inset-0 z-[140] flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl md:rounded-3xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE5] pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-3 py-1 text-[11px] font-extrabold text-pine-700">
              <MapPin className="h-3.5 w-3.5" /> Service Address Required
            </span>
            <h2 className="mt-2 text-xl font-black text-ink">Share Your Service Location</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              We only ask for your location when you book a worker so the assigned specialist knows where to arrive.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
            aria-label="Close location prompt"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          {/* Primary GPS Button */}
          <button
            type="button"
            onClick={handleShareCurrentLocation}
            disabled={detecting}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-pine-600 px-4 py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
          >
            <LocateFixed className={`h-4 w-4 ${detecting ? 'animate-spin' : ''}`} />
            <span>{detecting ? 'Detecting English Street Address...' : 'Share Current Location'}</span>
          </button>

          {/* Permission Denied / Device GPS Off Alert + Retry */}
          {isDeniedOrOff && (
            <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-950">
              <div className="flex items-start gap-2.5">
                {permissionState === 'denied' ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <div className="space-y-1">
                  <p className="font-extrabold text-rose-900">
                    {permissionState === 'denied'
                      ? 'Browser Location Permission Blocked'
                      : 'Location / GPS Needs Attention'}
                  </p>
                  <p className="leading-relaxed">
                    {gpsError ||
                      'Turn on your device Location/GPS and grant location permission to FixFlow in your browser site settings.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleShareCurrentLocation}
                disabled={detecting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-rose-800 disabled:opacity-60"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Enable Location &amp; Retry</span>
              </button>
            </div>
          )}

          {/* Captured Confirmation Banner */}
          {capturedLocation?.englishAddress && (
            <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <div>
                  <p className="font-extrabold text-emerald-900">
                    You have shared your current location: {capturedLocation.englishAddress}
                  </p>
                  <p className="mt-1 text-[11px] text-emerald-800">
                    {capturedLocation.source === 'gps'
                      ? 'GPS address verified in English. Navigation coordinates are shared silently in the background only with your assigned worker.'
                      : 'Manual English service address saved for this booking.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Manual English Address Fallback */}
          <form onSubmit={handleSaveManualAddress} className="space-y-2 rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-4">
            <label className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
              <Edit3 className="h-3.5 w-3.5 text-pine-700" />
              <span>Or Enter English Address Manually</span>
            </label>
            <p className="text-[11px] text-slate-500">
              Prefer not to use GPS? Type your house/flat number, street, locality, and city in English.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="e.g., Flat 402, Green Park Road, Sector 4, Jaipur"
                className="min-w-0 flex-1 rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs text-ink focus:border-pine-600 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-ink px-4 py-2 text-xs font-extrabold text-white transition hover:bg-slate-800"
              >
                Use Address
              </button>
            </div>
          </form>

          {/* Proceed Button */}
          <button
            type="button"
            disabled={!capturedLocation?.englishAddress}
            onClick={handleProceed}
            className="w-full rounded-2xl bg-pine-700 py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-800 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Confirm &amp; Continue Booking
          </button>
        </div>
      </div>
    </div>
  );
}
