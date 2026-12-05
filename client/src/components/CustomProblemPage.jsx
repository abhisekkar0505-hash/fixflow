import React, { useState, useEffect, useCallback } from 'react';
import {
  Wrench,
  Upload,
  MapPin,
  LocateFixed,
  UserCheck,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Star,
  PlusCircle,
  XCircle,
  ArrowRight,
  FileText,
} from 'lucide-react';
import { apiRequest, JAIPUR_NEIGHBORHOODS, emitCrossTabSync } from '../api/client';
import { reverseGeocodeEnglish } from '../utils/locationUtils';

const CATEGORY_OPTIONS = [
  { value: 'PLUMBING', label: 'Plumbing (Leaks, Taps, Drains, Pipes)' },
  { value: 'ELECTRICAL', label: 'Electrical (Wiring, Switches, Fans, MCB)' },
  { value: 'APPLIANCE_HVAC', label: 'AC & Appliances (Cooling, Washer, RO)' },
  { value: 'CLEANING', label: 'Deep Home Cleaning (Kitchen, Bath, Sanitization)' },
  { value: 'CARPENTRY', label: 'Carpentry (Locks, Hinges, Doors, Fixtures)' },
];

const CUSTOM_BASE_VISIT_FEE = 199;

export default function CustomProblemPage({
  user,
  extraWorkCatalog = {},
  initialPrefill = null,
  onBooked,
  onRequireHomeowner,
  notify,
  navigate,
}) {
  const [tradeRole, setTradeRole] = useState(initialPrefill?.tradeRole || 'PLUMBING');
  const [customTitle, setCustomTitle] = useState(initialPrefill?.customTitle || '');
  const [customDescription, setCustomDescription] = useState(initialPrefill?.customDescription || '');
  const [additionalInstructions, setAdditionalInstructions] = useState(
    initialPrefill?.additionalInstructions || ''
  );
  const [photos, setPhotos] = useState([]);
  const [photoPreviews, setPhotoPreviews] = useState([]);
  const [selectedExtras, setSelectedExtras] = useState([]);
  const [extraWorkNote, setExtraWorkNote] = useState('');
  const [selectedLocIdx, setSelectedLocIdx] = useState(0);
  const [liveCoords, setLiveCoords] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('prompt');
  const [customAddress, setCustomAddress] = useState(user?.addressLabel || JAIPUR_NEIGHBORHOODS[0].label);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyData, setNearbyData] = useState(null);
  const [selectedWorkerId, setSelectedWorkerId] = useState('');
  const [liveLocationConsent, setLiveLocationConsent] = useState(false);
  const [scopeChecked, setScopeChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const checkNearby = useCallback(async (role, lat, lng) => {
    if (!user || !role) return;
    setNearbyLoading(true);
    try {
      const res = await apiRequest(
        `/api/bookings/check-nearby?tradeRole=${encodeURIComponent(role)}&lat=${lat}&lng=${lng}`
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
  }, [user]);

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
    if (!user) return;
    const addr = user.addressLabel || JAIPUR_NEIGHBORHOODS[0].label;
    setCustomAddress(addr);
    const coords = user.location?.coordinates;
    if (coords && coords.length === 2) {
      setLiveCoords({ lat: coords[1], lng: coords[0] });
      checkNearby(tradeRole, coords[1], coords[0]);
    } else {
      const preset = JAIPUR_NEIGHBORHOODS[selectedLocIdx] || JAIPUR_NEIGHBORHOODS[0];
      checkNearby(tradeRole, preset.lat, preset.lng);
    }
  }, [tradeRole, user?._id, checkNearby]);

  useEffect(() => {
    return () => {
      photoPreviews.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [photoPreviews]);

  function handlePhotoChange(e) {
    const files = Array.from(e.target.files || []).slice(0, 3);
    photoPreviews.forEach((url) => URL.revokeObjectURL(url));
    setPhotos(files);
    setPhotoPreviews(files.map((f) => URL.createObjectURL(f)));
  }

  function removePhoto(index) {
    URL.revokeObjectURL(photoPreviews[index]);
    setPhotos((prev) => prev.filter((_, i) => i !== index));
    setPhotoPreviews((prev) => prev.filter((_, i) => i !== index));
  }

  function handleDetectGps() {
    if (!navigator.geolocation) {
      setGpsStatus('unsupported');
      notify?.('Geolocation is not supported in this browser.', 'error');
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
        checkNearby(tradeRole, lat, lng);
      },
      (err) => {
        setNearbyLoading(false);
        if (err.code === 1) setGpsStatus('denied');
        notify?.(`Could not detect GPS (${err.message}). Choose an area or type manual address.`, 'warning');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  const availableExtras = extraWorkCatalog[tradeRole] || [];
  const chosenExtras = availableExtras.filter((e) => selectedExtras.includes(e.name));
  const extraWorkCharge = chosenExtras.reduce((sum, item) => sum + item.price, 0);
  const grossSubtotal = CUSTOM_BASE_VISIT_FEE + extraWorkCharge;
  const isPro = user?.subscriptionPlan === 'preventive_pro';
  const discount = isPro ? Math.round(grossSubtotal * 0.15) : 0;
  const finalTotal = Math.max(0, grossSubtotal - discount);

  const currentPreset = JAIPUR_NEIGHBORHOODS[selectedLocIdx] || JAIPUR_NEIGHBORHOODS[0];
  const activeLat = liveCoords ? liveCoords.lat : currentPreset.lat;
  const activeLng = liveCoords ? liveCoords.lng : currentPreset.lng;
  const noNearbyWorkers = nearbyData && nearbyData.withinRangeCount === 0;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user || user.role !== 'homeowner') {
      onRequireHomeowner?.();
      return;
    }
    if (!customTitle.trim() || customDescription.trim().length < 10) {
      notify?.('Please provide a clear title and problem description (at least 10 characters).', 'error');
      return;
    }
    if (!scopeChecked || noNearbyWorkers) return;

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('tradeRole', tradeRole);
      fd.append('customTitle', customTitle.trim());
      fd.append('customDescription', customDescription.trim());
      fd.append('additionalInstructions', additionalInstructions.trim());
      fd.append('address', customAddress.trim() || currentPreset.label);
      fd.append('lat', String(activeLat));
      fd.append('lng', String(activeLng));
      fd.append('scopeAccepted', 'true');
      fd.append('liveLocationConsent', liveLocationConsent ? 'true' : 'false');
      if (selectedWorkerId) fd.append('preferredTechnicianId', selectedWorkerId);
      if (chosenExtras.length > 0) fd.append('requestedExtraWork', JSON.stringify(chosenExtras));
      if (extraWorkNote.trim()) fd.append('extraWorkNote', extraWorkNote.trim());
      photos.forEach((file) => fd.append('photos', file));

      const res = await apiRequest('/api/bookings/custom', {
        method: 'POST',
        isFormData: true,
        body: fd,
      });
      notify?.(`Custom request "${customTitle.trim()}" submitted! ₹${finalTotal} inspection escrow locked.`);
      emitCrossTabSync('BOOKING_CREATED', res.booking);
      onBooked?.(res.booking);
      navigate?.('/book');
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFECE5] pb-5">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-3 py-1 text-xs font-extrabold text-pine-700">
              <FileText className="h-3.5 w-3.5" /> Custom Problem Request
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-ink sm:text-3xl">
              Describe a Custom Home Repair Issue
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Can&apos;t find your exact problem in our fixed catalog? Describe it in your own words, attach up to 3 photos, and nearby verified specialists can inspect and quote transparently.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate?.('/book')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFDCD4] bg-[#FAF9F6] px-4 py-2 text-xs font-bold text-ink hover:bg-slate-100"
          >
            Back to Standard Services <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-extrabold text-ink">
                Service Category *
              </label>
              <select
                value={tradeRole}
                onChange={(e) => {
                  setTradeRole(e.target.value);
                  setSelectedExtras([]);
                }}
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3.5 py-2.5 text-sm font-semibold text-ink focus:border-pine-600 focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-extrabold text-ink">
                Short Problem Title *
              </label>
              <input
                required
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="e.g., Concealed Shower Diverter Leakage Behind Wall"
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3.5 py-2.5 text-sm text-ink focus:border-pine-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-extrabold text-ink">
              Detailed Problem Description *
            </label>
            <textarea
              required
              rows={4}
              value={customDescription}
              onChange={(e) => setCustomDescription(e.target.value)}
              placeholder="Explain what is happening, since when, brand/model if appliance, and what repair outcome you expect..."
              className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3.5 py-2.5 text-sm text-ink focus:border-pine-600 focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-extrabold text-ink">
                Additional Instructions (Optional)
              </label>
              <input
                value={additionalInstructions}
                onChange={(e) => setAdditionalInstructions(e.target.value)}
                placeholder="e.g., Gate code, parking info, call before ringing bell"
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3.5 py-2.5 text-sm text-ink focus:border-pine-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-extrabold text-ink">
                Upload Problem Photos (Optional, up to 3)
              </label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#DFDCD4] bg-[#FAF9F6] px-4 py-2.5 text-xs font-bold text-slate-700 hover:border-pine-600 hover:text-pine-700">
                <Upload className="h-4 w-4" />
                <span>{photos.length > 0 ? `${photos.length} photo(s) attached` : 'Choose JPG/PNG Photos'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {photoPreviews.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {photoPreviews.map((src, idx) => (
                <div key={src} className="relative overflow-hidden rounded-xl border border-[#DFDCD4]">
                  <img src={src} alt={`Custom issue ${idx + 1}`} className="h-20 w-24 object-cover" />
                  <button
                    type="button"
                    onClick={() => removePhoto(idx)}
                    className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white hover:bg-rose-600"
                  >
                    <XCircle className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Optional Additional Work Add-ons */}
          {availableExtras.length > 0 && (
            <div className="rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-4 space-y-3">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <PlusCircle className="h-3.5 w-3.5 text-pine-700" />
                <span>Add Pre-Priced Additional Tasks (Optional)</span>
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                {availableExtras.map((extra) => {
                  const checked = selectedExtras.includes(extra.name);
                  return (
                    <label
                      key={extra.name}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 text-xs ${
                        checked ? 'border-pine-600 bg-pine-50/70' : 'border-[#DFDCD4] bg-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedExtras((prev) =>
                              prev.includes(extra.name)
                                ? prev.filter((i) => i !== extra.name)
                                : [...prev, extra.name]
                            )
                          }
                          className="accent-pine-600"
                        />
                        {extra.name}
                      </span>
                      <span className="font-extrabold text-pine-700">+₹{extra.price}</span>
                    </label>
                  );
                })}
              </div>
              <input
                type="text"
                value={extraWorkNote}
                onChange={(e) => setExtraWorkNote(e.target.value)}
                placeholder="Any extra task note for the worker's on-site assessment quote..."
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs"
              />
            </div>
          )}

          {/* Location + Explicit Permission & Live Sharing Consent */}
          <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4 space-y-3">
            <div className="rounded-xl border border-pine-200 bg-white p-3 text-[11px] leading-relaxed text-slate-600">
              <p className="font-extrabold text-ink">Location Privacy &amp; Explicit Permission:</p>
              <p>
                FixFlow never turns on live GPS automatically. Click <strong>Allow &amp; Detect GPS</strong> to confirm your address once, or use manual address fallback if GPS is denied/unavailable. Live location sharing with the worker stays <strong>OFF</strong> unless you explicitly consent below, and only begins after assignment.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                  <MapPin className="h-3.5 w-3.5 text-pine-600" />
                  <span>Confirmed Service Location (Real GPS or Manual Address)</span>
                </p>
                {gpsStatus === 'granted' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3" /> Browser Permission: Granted
                  </span>
                ) : gpsStatus === 'denied' || gpsStatus === 'unsupported' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                    <ShieldAlert className="h-3 w-3" /> {gpsStatus === 'denied' ? 'Permission Denied — Manual Fallback' : 'GPS Unavailable — Manual Fallback'}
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
                className="inline-flex items-center gap-1.5 rounded-full bg-pine-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-pine-700"
              >
                <LocateFixed className="h-3 w-3" /> Allow &amp; Detect GPS
              </button>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <select
                value={liveCoords ? 'gps' : selectedLocIdx}
                onChange={(e) => {
                  if (e.target.value === 'gps') return;
                  const idx = Number(e.target.value);
                  setSelectedLocIdx(idx);
                  setLiveCoords(null);
                  const chosen = JAIPUR_NEIGHBORHOODS[idx];
                  setCustomAddress(chosen.label);
                  checkNearby(tradeRole, chosen.lat, chosen.lng);
                }}
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs font-semibold"
              >
                {liveCoords && (
                  <option value="gps">
                    GPS Pin ({liveCoords.lat}, {liveCoords.lng})
                  </option>
                )}
                {JAIPUR_NEIGHBORHOODS.map((n, idx) => (
                  <option key={n.label} value={idx}>
                    {n.label}
                  </option>
                ))}
              </select>

              <input
                required
                value={customAddress}
                onChange={(e) => setCustomAddress(e.target.value)}
                placeholder="Confirmed Street / Apartment Address"
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs"
              />
            </div>

            {/* Nearby Worker Selection */}
            <div className="border-t border-[#E5E2DA] pt-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <UserCheck className="h-3.5 w-3.5 text-pine-600" />
                <span>Nearby Verified {tradeRole} Workers</span>
              </p>

              {nearbyLoading ? (
                <p className="text-xs text-slate-500">Scanning verified workers within 15 km...</p>
              ) : noNearbyWorkers ? (
                <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    No verified online {tradeRole} worker is currently within 15 km of this address. Switch area or ask the worker to go Online.
                  </span>
                </div>
              ) : nearbyData?.nearbyWorkers?.length > 0 ? (
                <div className="space-y-2">
                  {nearbyData.nearbyWorkers.map((w) => (
                    <label
                      key={w._id}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border p-2.5 text-xs ${
                        selectedWorkerId === w._id
                          ? 'border-pine-600 bg-pine-50/70'
                          : 'border-[#DFDCD4] bg-white'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-bold text-ink">
                        <input
                          type="radio"
                          name="customWorker"
                          checked={selectedWorkerId === w._id}
                          onChange={() => setSelectedWorkerId(w._id)}
                          className="accent-pine-600"
                        />
                        {w.name} ({w.addressLabel})
                      </span>
                      <span className="inline-flex items-center gap-2">
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                          {(w.distanceMeters / 1000).toFixed(1)} km
                        </span>
                        <span className="flex items-center gap-0.5 font-bold text-amber-700">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-500" /> {w.ratingAverage}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-pine-200 bg-pine-50/70 p-4">
            <input
              type="checkbox"
              checked={liveLocationConsent}
              onChange={(e) => setLiveLocationConsent(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-pine-600"
            />
            <span className="text-xs font-semibold leading-relaxed text-pine-950">
              <strong>Share Live Location With Assigned Worker (Optional Consent):</strong> Allow live GPS tracking only after a worker accepts this request. You can stop sharing at any time.
            </span>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4">
            <input
              type="checkbox"
              checked={scopeChecked}
              onChange={(e) => setScopeChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-pine-600"
            />
            <span className="text-xs font-semibold leading-relaxed text-amber-950">
              I confirm this ₹{CUSTOM_BASE_VISIT_FEE} Custom Inspection & Assessment booking covers on-site diagnosis and agreed repair work. If additional complex repair charges are proposed by the worker after inspecting photos/site, they require my explicit in-app approval first.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-4">
            <div className="space-y-0.5 text-xs text-slate-600">
              <p>
                Inspection & Custom Dispatch Fee: <strong className="text-ink">₹{CUSTOM_BASE_VISIT_FEE}</strong>
              </p>
              {extraWorkCharge > 0 && (
                <p>
                  Additional Pre-Priced Tasks: <strong className="text-pine-700">+₹{extraWorkCharge}</strong>
                </p>
              )}
              {isPro && <p className="font-bold text-pine-700">Preventive Pro 15% OFF: -₹{discount}</p>}
              <p className="text-sm font-extrabold text-ink">Total Escrow Estimate: ₹{finalTotal}</p>
            </div>
            <button
              type="submit"
              disabled={!scopeChecked || submitting || noNearbyWorkers}
              className="inline-flex items-center gap-2 rounded-2xl bg-pine-600 px-6 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Wrench className="h-4 w-4" />
              {submitting ? 'Submitting Request...' : `Hold ₹${finalTotal} & Submit Custom Problem`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
