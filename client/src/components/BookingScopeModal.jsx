import React, { useState, useEffect, useCallback } from 'react';
import {
  XCircle,
  Check,
  ShieldCheck,
  MapPin,
  LocateFixed,
  UserCheck,
  AlertTriangle,
  Star,
} from 'lucide-react';
import { apiRequest, JAIPUR_NEIGHBORHOODS } from '../api/client';

const BOOKING_AREA_OPTIONS = [
  ...JAIPUR_NEIGHBORHOODS,
  { label: 'Connaught Place, New Delhi (Out-of-Range >250km Test)', lat: 28.6315, lng: 77.2167 },
];

export default function BookingScopeModal({
  service,
  user,
  onClose,
  onBooked,
  onRequireHomeowner,
  notify,
}) {
  const [scopeChecked, setScopeChecked] = useState(false);
  const [selectedLocIdx, setSelectedLocIdx] = useState(0);
  const [liveCoords, setLiveCoords] = useState(null);
  const [customAddress, setCustomAddress] = useState('B-42, Malviya Nagar, Jaipur');
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyData, setNearbyData] = useState(null);
  const [selectedWorkerId, setSelectedWorkerId] = useState(''); // '' = Auto-Dispatch
  const [submitting, setSubmitting] = useState(false);

  const checkNearby = useCallback(
    async (tradeRole, lat, lng) => {
      if (!user || !tradeRole) return;
      setNearbyLoading(true);
      try {
        const res = await apiRequest(
          `/api/bookings/check-nearby?tradeRole=${encodeURIComponent(tradeRole)}&lat=${lat}&lng=${lng}`
        );
        setNearbyData(res);
        // Default to first nearby worker if available so user sees actual worker ready to book
        if (res.nearbyWorkers?.length > 0) {
          setSelectedWorkerId((prev) =>
            res.nearbyWorkers.some((w) => w._id === prev) ? prev : res.nearbyWorkers[0]._id
          );
        } else {
          setSelectedWorkerId('');
        }
      } catch {
        setNearbyData(null);
      } finally {
        setNearbyLoading(false);
      }
    },
    [user]
  );

  useEffect(() => {
    if (!service) return;
    setScopeChecked(false);
    const addr = user?.addressLabel || BOOKING_AREA_OPTIONS[0].label;
    setCustomAddress(addr);

    const coords = user?.location?.coordinates;
    const idx = BOOKING_AREA_OPTIONS.findIndex((n) => n.label === addr);
    if (idx >= 0) {
      setSelectedLocIdx(idx);
      setLiveCoords(null);
      checkNearby(service.tradeRole, BOOKING_AREA_OPTIONS[idx].lat, BOOKING_AREA_OPTIONS[idx].lng);
    } else if (coords && coords.length === 2) {
      setLiveCoords({ lat: coords[1], lng: coords[0] });
      checkNearby(service.tradeRole, coords[1], coords[0]);
    } else {
      setSelectedLocIdx(0);
      setLiveCoords(null);
      checkNearby(service.tradeRole, BOOKING_AREA_OPTIONS[0].lat, BOOKING_AREA_OPTIONS[0].lng);
    }
  }, [service, user?.addressLabel, user?.location?.coordinates?.[0], user?.location?.coordinates?.[1], checkNearby]);

  if (!service) return null;

  const isPro = user?.subscriptionPlan === 'preventive_pro';
  const discount = isPro ? Math.round(service.fixedPrice * 0.15) : 0;
  const finalTotal = service.fixedPrice - discount;
  const currentPreset = BOOKING_AREA_OPTIONS[selectedLocIdx] || BOOKING_AREA_OPTIONS[0];
  const activeLat = liveCoords ? liveCoords.lat : currentPreset.lat;
  const activeLng = liveCoords ? liveCoords.lng : currentPreset.lng;

  const noNearbyWorkers = nearbyData && nearbyData.withinRangeCount === 0;

  function handleDetectGps() {
    if (!navigator.geolocation) {
      notify?.('Geolocation is not supported in this browser.', 'error');
      return;
    }
    setNearbyLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setLiveCoords({ lat, lng });
        setCustomAddress(`Live GPS (${lat}, ${lng})`);
        checkNearby(service.tradeRole, lat, lng);
      },
      (err) => {
        setNearbyLoading(false);
        notify?.(`Could not get GPS (${err.message}). Choose an area below.`, 'warning');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleConfirmBooking(e) {
    e.preventDefault();
    if (!scopeChecked || noNearbyWorkers) return;

    if (!user || user.role !== 'homeowner') {
      onRequireHomeowner?.();
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/api/bookings', {
        method: 'POST',
        body: {
          serviceId: service._id,
          address: customAddress || currentPreset.label,
          lat: activeLat,
          lng: activeLng,
          scopeAccepted: true,
          preferredTechnicianId: selectedWorkerId || null,
        },
      });
      notify?.(
        selectedWorkerId
          ? `Booking sent directly to your chosen nearby worker! ₹${finalTotal} held safely in escrow.`
          : `Booking confirmed! ₹${finalTotal} held safely in escrow. Alerted ${res.matchedTechniciansCount} nearby worker(s).`
      );
      onBooked?.(res.booking);
      onClose();
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#EFECE5] pb-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-pine-50 px-3 py-1 text-xs font-bold text-pine-700">
              <ShieldCheck className="h-3.5 w-3.5" /> Mandatory Scope-Lock & Proximity Check
            </span>
            <h3 className="mt-2 text-xl font-extrabold text-ink">{service.title}</h3>
            <p className="text-xs text-slate-500">
              Confirm your location, choose a verified nearby worker, and lock work boundaries before booking.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
          >
            <XCircle className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleConfirmBooking} className="mt-5 space-y-5">
          {/* Included vs Excluded */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <p className="text-xs font-extrabold uppercase text-emerald-900">
                ✅ Work Included
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-emerald-950">
                {service.includedTasks.map((t) => (
                  <li key={t} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
              <p className="text-xs font-extrabold uppercase text-rose-900">
                ❌ Work NOT Included
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-rose-950">
                {service.excludedTasks.map((t) => (
                  <li key={t} className="flex items-start gap-2">
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Location + Live GPS */}
          <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <MapPin className="h-3.5 w-3.5 text-pine-600" />
                <span>Service Location & Proximity Check (Max 15 km)</span>
              </p>
              <button
                type="button"
                onClick={handleDetectGps}
                className="inline-flex items-center gap-1 rounded-full bg-pine-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-pine-700"
              >
                <LocateFixed className="h-3 w-3" /> Use My Live GPS
              </button>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Area / City Pin
                </label>
                <select
                  value={liveCoords ? 'gps' : selectedLocIdx}
                  onChange={(e) => {
                    if (e.target.value === 'gps') return;
                    const idx = Number(e.target.value);
                    setSelectedLocIdx(idx);
                    setLiveCoords(null);
                    const chosen = BOOKING_AREA_OPTIONS[idx];
                    setCustomAddress(chosen.label);
                    checkNearby(service.tradeRole, chosen.lat, chosen.lng);
                  }}
                  className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs font-semibold"
                >
                  {liveCoords && (
                    <option value="gps">
                      Live GPS ({liveCoords.lat}, {liveCoords.lng})
                    </option>
                  )}
                  {BOOKING_AREA_OPTIONS.map((n, idx) => (
                    <option key={n.label} value={idx}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Doorstep Address Note
                </label>
                <input
                  required
                  value={customAddress}
                  onChange={(e) => setCustomAddress(e.target.value)}
                  className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* Nearby Worker Selection */}
            <div className="border-t border-[#E5E2DA] pt-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <UserCheck className="h-3.5 w-3.5 text-pine-600" />
                <span>Choose & Book a Nearby Verified Worker</span>
              </p>

              {nearbyLoading ? (
                <p className="text-xs text-slate-500">Checking nearby verified workers within 15 km...</p>
              ) : noNearbyWorkers ? (
                <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div>
                    <p className="font-extrabold">
                      No verified worker is nearby your location (within 15 km)!
                    </p>
                    <p className="mt-0.5">
                      {nearbyData.nearestDistanceMeters !== null
                        ? `Nearest verified worker is ${(nearbyData.nearestDistanceMeters / 1000).toFixed(1)} km away. Booking is blocked so you don't wait hours. Switch to a Jaipur area or move a worker near your GPS in the Worker Portal.`
                        : 'No verified online workers are active for this trade right now (if Carpenter, approve KYC in Manager Console first).'}
                    </p>
                  </div>
                </div>
              ) : nearbyData?.nearbyWorkers?.length > 0 ? (
                <div className="space-y-2">
                  {nearbyData.nearbyWorkers.map((w) => (
                    <label
                      key={w._id}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 text-xs transition ${
                        selectedWorkerId === w._id
                          ? 'border-pine-600 bg-pine-50/70'
                          : 'border-[#DFDCD4] bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="chosenWorker"
                          checked={selectedWorkerId === w._id}
                          onChange={() => setSelectedWorkerId(w._id)}
                          className="accent-pine-600"
                        />
                        <div>
                          <p className="font-extrabold text-ink">{w.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {w.addressLabel} • {w.completedJobsCount} jobs
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                          {(w.distanceMeters / 1000).toFixed(1)} km away
                        </span>
                        <p className="mt-0.5 flex items-center justify-end gap-0.5 text-[11px] font-bold text-amber-700">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-500" /> {w.ratingAverage}
                        </p>
                      </div>
                    </label>
                  ))}

                  <label
                    className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 text-xs ${
                      selectedWorkerId === ''
                        ? 'border-pine-600 bg-pine-50/70'
                        : 'border-[#DFDCD4] bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="radio"
                        name="chosenWorker"
                        checked={selectedWorkerId === ''}
                        onChange={() => setSelectedWorkerId('')}
                        className="accent-pine-600"
                      />
                      <span className="font-bold text-ink">
                        Auto-Dispatch to Fastest Nearby Worker ({nearbyData.withinRangeCount} available)
                      </span>
                    </div>
                  </label>
                </div>
              ) : null}
            </div>
          </div>

          {/* Mandatory Checkbox */}
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
            <input
              type="checkbox"
              checked={scopeChecked}
              onChange={(e) => setScopeChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-pine-600"
            />
            <span className="text-xs font-semibold leading-relaxed text-amber-950">
              I agree that the worker will strictly perform ONLY the booked job listed under "Work Included" and will not be asked for free extra work. Any spare parts will be approved inside FixFlow at fixed prices.
            </span>
          </label>

          {user && user.role !== 'homeowner' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900">
              You are currently viewing as <strong>{user.role}</strong>. Click below or switch to{' '}
              <strong>Homeowner (Pro)</strong> to place a booking.
            </div>
          )}

          {/* Price Escrow Summary */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-4">
            <div className="text-xs text-slate-600">
              <p>
                Base Price: <strong className="text-ink">₹{service.fixedPrice}</strong>
                {isPro && (
                  <span className="ml-2 font-bold text-pine-700">
                    (-₹{discount} Preventive Pro 15% OFF)
                  </span>
                )}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Held safely in escrow until Before/After photos + 4-digit Secret Code verification.
              </p>
            </div>
            <button
              type="submit"
              disabled={!scopeChecked || submitting || noNearbyWorkers}
              className="rounded-2xl bg-pine-600 px-6 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {submitting
                ? 'Dispatching...'
                : noNearbyWorkers
                ? 'No Worker Within 15 km'
                : user?.role !== 'homeowner'
                ? 'Switch to Homeowner & Book'
                : `Hold ₹${finalTotal} & Book Worker`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
