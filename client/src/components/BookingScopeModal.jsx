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
  PlusCircle,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest, JAIPUR_NEIGHBORHOODS, emitCrossTabSync } from '../api/client';
import { reverseGeocodeEnglish } from '../utils/locationUtils';

const BOOKING_AREA_OPTIONS = [
  ...JAIPUR_NEIGHBORHOODS,
  { label: 'Connaught Place, New Delhi (Out-of-Range >250km Test)', lat: 28.6315, lng: 77.2167 },
];

export default function BookingScopeModal({
  service,
  extraWorkCatalog = {},
  user,
  onClose,
  onBooked,
  onRequireHomeowner,
  notify,
}) {
  const [scopeChecked, setScopeChecked] = useState(false);
  const [selectedLocIdx, setSelectedLocIdx] = useState(0);
  const [liveCoords, setLiveCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('prompt');
  const [customAddress, setCustomAddress] = useState('B-42, Malviya Nagar, Jaipur');
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyData, setNearbyData] = useState(null);
  const [selectedWorkerId, setSelectedWorkerId] = useState('');
  const [selectedExtras, setSelectedExtras] = useState([]);
  const [extraWorkNote, setExtraWorkNote] = useState('');
  const [liveLocationConsent, setLiveLocationConsent] = useState(false);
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
    if (!navigator?.geolocation) {
      setGpsStatus('unsupported');
      return;
    }
    let mounted = true;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          if (!mounted) return;
          setGpsStatus(res.state);
          res.onchange = () => {
            if (mounted) setGpsStatus(res.state);
          };
        })
        .catch(() => {
          if (mounted) setGpsStatus('prompt');
        });
    }
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!service) return;
    setScopeChecked(false);
    setSelectedExtras([]);
    setExtraWorkNote('');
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

  const availableExtras = extraWorkCatalog[service.tradeRole] || [];
  const chosenExtraObjects = availableExtras.filter((e) => selectedExtras.includes(e.name));
  const extraWorkCharge = chosenExtraObjects.reduce((sum, item) => sum + item.price, 0);
  const grossSubtotal = service.fixedPrice + extraWorkCharge;
  const isPro = user?.subscriptionPlan === 'preventive_pro';
  const discount = isPro ? Math.round(grossSubtotal * 0.15) : 0;
  const finalTotal = Math.max(0, grossSubtotal - discount);

  const currentPreset = BOOKING_AREA_OPTIONS[selectedLocIdx] || BOOKING_AREA_OPTIONS[0];
  const activeLat = liveCoords ? liveCoords.lat : currentPreset.lat;
  const activeLng = liveCoords ? liveCoords.lng : currentPreset.lng;
  const noNearbyWorkers = nearbyData && nearbyData.withinRangeCount === 0;

  function toggleExtra(name) {
    setSelectedExtras((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  }

  function handleDetectGps() {
    if (!navigator.geolocation) {
      setGpsStatus('unsupported');
      notify?.('Geolocation is not supported in this browser. Enter your manual address below.', 'error');
      return;
    }
    setNearbyLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsStatus('granted');
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setLiveCoords({ lat, lng });
        const parsed = await reverseGeocodeEnglish(lat, lng);
        setCustomAddress(parsed.summary);
        checkNearby(service.tradeRole, lat, lng);
      },
      (err) => {
        setNearbyLoading(false);
        if (err.code === 1) setGpsStatus('denied');
        notify?.(`Could not get GPS (${err.message}). Choose an area or type your manual address.`, 'warning');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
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
          address: customAddress.trim() || currentPreset.label,
          lat: activeLat,
          lng: activeLng,
          scopeAccepted: true,
          preferredTechnicianId: selectedWorkerId || null,
          requestedExtraWork: chosenExtraObjects,
          extraWorkNote: extraWorkNote.trim(),
          liveLocationConsent: Boolean(liveLocationConsent),
        },
      });
      notify?.(
        selectedWorkerId
          ? `Booking sent to your chosen nearby worker! ₹${finalTotal} held safely in escrow.`
          : `Booking confirmed! ₹${finalTotal} held safely in escrow. Alerted ${res.matchedTechniciansCount} nearby worker(s).`
      );
      emitCrossTabSync('BOOKING_CREATED', res.booking);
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
              Confirm your GPS/address, optionally add extra tasks, pick a nearby worker, and review itemized pricing.
            </p>
          </div>
          <button
            type="button"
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
              <p className="text-xs font-extrabold uppercase text-emerald-900">✅ Work Included</p>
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
              <p className="text-xs font-extrabold uppercase text-rose-900">❌ Work NOT Included</p>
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

          {/* Additional Work Section */}
          <div className="rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <PlusCircle className="h-3.5 w-3.5 text-pine-700" />
                <span>Additional Work (Optional)</span>
              </p>
              <span className="text-[11px] font-semibold text-slate-500">
                Configurable rate-card add-ons
              </span>
            </div>

            {availableExtras.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2">
                {availableExtras.map((extra) => {
                  const checked = selectedExtras.includes(extra.name);
                  return (
                    <label
                      key={extra.name}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 text-xs transition ${
                        checked
                          ? 'border-pine-600 bg-pine-50/80 text-pine-950'
                          : 'border-[#DFDCD4] bg-white hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleExtra(extra.name)}
                          className="accent-pine-600"
                        />
                        {extra.name}
                      </span>
                      <span className="shrink-0 font-extrabold text-pine-700">+₹{extra.price}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Describe Unlisted Additional Work (Worker assesses & proposes approved quote)
              </label>
              <input
                type="text"
                value={extraWorkNote}
                onChange={(e) => setExtraWorkNote(e.target.value)}
                placeholder="e.g., Also check kitchen sink valve — worker will submit revised quote for your approval"
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* Location + Explicit Permission & Live Sharing Consent */}
          <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4 space-y-3">
            <div className="rounded-xl border border-pine-200 bg-white p-3 text-[11px] leading-relaxed text-slate-600">
              <p className="font-extrabold text-ink">Why FixFlow asks for your location:</p>
              <p>
                We only read your browser GPS when you click <strong>Allow &amp; Detect GPS</strong> below to confirm nearby workers (&le;15 km). Live location sharing with a worker stays <strong>OFF</strong> by default unless you separately opt in below—and only activates after a worker is assigned.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                  <MapPin className="h-3.5 w-3.5 text-pine-600" />
                  <span>Confirm Service Location</span>
                </p>
                {gpsStatus === 'granted' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" /> Browser Permission: Granted
                  </span>
                ) : gpsStatus === 'denied' || gpsStatus === 'unsupported' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                    <ShieldAlert className="h-3 w-3" /> {gpsStatus === 'denied' ? 'Permission Denied — Enter Address Manually' : 'GPS Unavailable — Use Manual Address'}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    Explicit Click Required
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleDetectGps}
                className="inline-flex items-center gap-1 rounded-full bg-pine-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-pine-700"
              >
                <LocateFixed className="h-3 w-3" /> Allow &amp; Detect GPS
              </button>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Manual Area Fallback / Detected Pin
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
                      GPS Pin ({liveCoords.lat}, {liveCoords.lng})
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
                  Confirmed Street / Apartment Address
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
                        ? `Nearest verified worker is ${(nearbyData.nearestDistanceMeters / 1000).toFixed(1)} km away. Choose a covered neighborhood or verify/online a worker in this area.`
                        : 'No verified online workers are active for this trade right now.'}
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

          {/* Separate Explicit Live-Location Sharing Consent */}
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-pine-200 bg-pine-50/70 p-4">
            <input
              type="checkbox"
              checked={liveLocationConsent}
              onChange={(e) => setLiveLocationConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-pine-600"
            />
            <span className="text-xs font-semibold leading-relaxed text-pine-950">
              <strong>Share Live Location With Assigned Worker (Optional Consent):</strong> Allow continuous real-time GPS updates only <em>after</em> a verified worker accepts this booking so they can navigate to you. You can stop sharing at any time, and tracking stops automatically when finished or cancelled.
            </span>
          </label>

          {/* Mandatory Checkbox */}
          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
            <input
              type="checkbox"
              checked={scopeChecked}
              onChange={(e) => setScopeChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-pine-600"
            />
            <span className="text-xs font-semibold leading-relaxed text-amber-950">
              I agree that the worker will strictly perform the booked job plus any listed/approved Additional Work, and that live GPS sharing stops automatically when the booking finishes.
            </span>
          </label>

          {user && user.role !== 'homeowner' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900">
              You are currently viewing as <strong>{user.role}</strong>. Click below or switch to{' '}
              <strong>Homeowner (Pro)</strong> to place a booking.
            </div>
          )}

          {/* Clear Itemized Price Breakdown */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-4">
            <div className="space-y-0.5 text-xs text-slate-600">
              <p>
                Main Service: <strong className="text-ink">₹{service.fixedPrice}</strong>
              </p>
              {extraWorkCharge > 0 && (
                <p>
                  Additional Work ({chosenExtraObjects.length} item{chosenExtraObjects.length > 1 ? 's' : ''}):{' '}
                  <strong className="text-pine-700">+₹{extraWorkCharge}</strong>
                </p>
              )}
              {isPro && (
                <p className="font-bold text-pine-700">
                  Preventive Pro 15% OFF: -₹{discount}
                </p>
              )}
              <p className="pt-0.5 text-sm font-extrabold text-ink">
                Total Estimated Price: ₹{finalTotal}
              </p>
              <p className="text-[11px] text-slate-500">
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
