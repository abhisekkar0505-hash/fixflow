import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Clock,
  KeyRound,
  MapPin,
  Phone,
  ShieldCheck,
  Star,
  CheckCircle2,
  AlertCircle,
  PlusCircle,
} from 'lucide-react';
import { apiRequest, TRADE_META, emitCrossTabSync } from '../api/client';
import PreBookingLocationModal from '../components/PreBookingLocationModal';

const TIME_SLOTS = [
  '09:00 AM - 11:00 AM',
  '11:00 AM - 01:00 PM',
  '02:00 PM - 04:00 PM',
  '04:00 PM - 06:00 PM',
  '06:00 PM - 08:00 PM',
];

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function BookWorkerPage({
  user,
  services = [],
  workers = [],
  extraWorkCatalog = {},
  userLocation = null,
  onUserLocationChanged,
  onBookingCreated,
  onEnsureHomeowner,
  notify,
}) {
  const { workerId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const selectedWorker = useMemo(() => {
    if (!workerId || workerId === 'any') return null;
    return workers.find((w) => String(w._id) === String(workerId)) || null;
  }, [workers, workerId]);

  const availableServices = useMemo(() => {
    if (selectedWorker) {
      const sameTrade = services.filter((s) => s.tradeRole === selectedWorker.tradeRole);
      return sameTrade.length > 0 ? sameTrade : services;
    }
    return services;
  }, [services, selectedWorker]);

  const queryServiceId = searchParams.get('serviceId') || '';
  const [selectedServiceId, setSelectedServiceId] = useState(queryServiceId);
  const [issueDescription, setIssueDescription] = useState('');
  const [preferredDate, setPreferredDate] = useState(getTodayDateString());
  const [selectedSlot, setSelectedSlot] = useState(TIME_SLOTS[0]);
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [selectedExtras, setSelectedExtras] = useState([]);
  const [extraWorkNote, setExtraWorkNote] = useState('');
  const [scopeAccepted, setScopeAccepted] = useState(false);

  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [pendingSubmitAfterLoc, setPendingSubmitAfterLoc] = useState(false);

  useEffect(() => {
    if (queryServiceId && availableServices.some((s) => s._id === queryServiceId)) {
      setSelectedServiceId(queryServiceId);
    } else if (!selectedServiceId && availableServices.length > 0) {
      setSelectedServiceId(availableServices[0]._id);
    }
  }, [queryServiceId, availableServices, selectedServiceId]);

  useEffect(() => {
    if (user?.phone && !customerPhone) {
      setCustomerPhone(user.phone);
    }
  }, [user?.phone, customerPhone]);

  const selectedService = useMemo(
    () => availableServices.find((s) => s._id === selectedServiceId) || availableServices[0] || null,
    [availableServices, selectedServiceId]
  );

  const tradeMeta = selectedService
    ? TRADE_META[selectedService.tradeRole] || TRADE_META.PLUMBING
    : selectedWorker
    ? TRADE_META[selectedWorker.tradeRole] || TRADE_META.PLUMBING
    : TRADE_META.PLUMBING;

  const extraOptions = selectedService ? extraWorkCatalog[selectedService.tradeRole] || [] : [];
  const chosenExtras = extraOptions.filter((item) => selectedExtras.includes(item.name));
  const extraCharge = chosenExtras.reduce((sum, item) => sum + item.price, 0);
  const basePrice = selectedService?.fixedPrice || 0;
  const grossTotal = basePrice + extraCharge;
  const isPro = user?.subscriptionPlan === 'preventive_pro';
  const discount = isPro ? Math.round(grossTotal * 0.15) : 0;
  const finalTotal = Math.max(0, grossTotal - discount);

  function toggleExtra(name) {
    setSelectedExtras((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  }

  function validateForm() {
    if (!selectedService) {
      return 'Please select a service package to book.';
    }
    if (issueDescription.trim().length < 5) {
      return 'Please describe your issue briefly (at least 5 characters) so the worker comes prepared.';
    }
    if (!preferredDate) {
      return 'Please choose a preferred service date.';
    }
    const digits = customerPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      return 'Please enter a valid 10-digit contact phone number.';
    }
    if (!scopeAccepted) {
      return 'Please tick the Scope-Lock agreement checkbox before confirming.';
    }
    return '';
  }

  async function finalizeBookingSubmission(locationObj) {
    setSubmitting(true);
    setFormError('');
    try {
      await onEnsureHomeowner?.();

      const bookingCode = `BK-${Date.now()}`;
      const res = await apiRequest('/api/bookings', {
        method: 'POST',
        body: {
          bookingCode,
          serviceId: selectedService._id,
          preferredTechnicianId: selectedWorker?._id || null,
          address: locationObj.englishAddress,
          lat: locationObj.source === 'gps' ? locationObj.lat : null,
          lng: locationObj.source === 'gps' ? locationObj.lng : null,
          locationSource: locationObj.source,
          issueDescription: issueDescription.trim(),
          preferredSlot: `${preferredDate} • ${selectedSlot}`,
          customerPhone: customerPhone.trim(),
          scopeAccepted: true,
          requestedExtraWork: chosenExtras,
          extraWorkNote: extraWorkNote.trim(),
          liveLocationConsent: locationObj.source === 'gps',
        },
      });

      const createdBooking = {
        ...res.booking,
        bookingCode: res.booking?.bookingCode || bookingCode,
        englishAddress: locationObj.englishAddress,
      };
      onBookingCreated?.(createdBooking);
      emitCrossTabSync('BOOKING_CREATED', createdBooking);
      notify?.(
        `Booking ${createdBooking.bookingCode} confirmed! Your 4-digit Start OTP is ready in My Bookings.`
      );
      navigate('/bookings');
    } catch (err) {
      setFormError(err.message || 'Could not create booking. Please try again.');
      notify?.(err.message || 'Booking failed', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError('');

    // Pre-Booking Location Gate: ask for location ONLY now if userLocation is null
    if (!userLocation || !userLocation.englishAddress) {
      setPendingSubmitAfterLoc(true);
      setLocationModalOpen(true);
      return;
    }

    await finalizeBookingSubmission(userLocation);
  }

  async function handleLocationConfirmedFromModal(capturedLocation) {
    onUserLocationChanged?.(capturedLocation);
    setLocationModalOpen(false);
    if (pendingSubmitAfterLoc) {
      setPendingSubmitAfterLoc(false);
      await finalizeBookingSubmission(capturedLocation);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <button
        type="button"
        onClick={() => navigate('/services')}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDCD4] bg-white px-4 py-1.5 text-xs font-extrabold text-ink transition hover:border-pine-600"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Services &amp; Workers</span>
      </button>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Booking Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm lg:col-span-7"
        >
          <div className="border-b border-[#EFECE5] pb-4">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${tradeMeta.badgeClass}`}>
              {tradeMeta.label} Booking
            </span>
            <h1 className="mt-2 text-2xl font-black text-ink">
              {selectedWorker ? `Book ${selectedWorker.name}` : 'Complete Your Booking'}
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              Fill in your repair details below. You will receive a unique 4-digit Start OTP upon confirmation.
            </p>
          </div>

          {formError && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-300 bg-rose-50 p-3.5 text-xs font-semibold text-rose-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{formError}</span>
            </div>
          )}

          {/* Service Selection */}
          <div>
            <label className="mb-1.5 block text-xs font-extrabold text-ink">
              Select Fixed-Price Service *
            </label>
            <select
              value={selectedServiceId}
              onChange={(e) => {
                setSelectedServiceId(e.target.value);
                setSelectedExtras([]);
              }}
              className="w-full rounded-xl border border-[#DFDCD4] bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold text-ink focus:border-pine-600 focus:bg-white focus:outline-none"
            >
              {availableServices.map((svc) => (
                <option key={svc._id} value={svc._id}>
                  {svc.title} — ₹{svc.fixedPrice} (~{svc.estimatedMins} mins)
                </option>
              ))}
            </select>
          </div>

          {/* English Address Status Box (Never shows raw lat/lng!) */}
          <div className="rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-pine-700" />
                <span className="text-xs font-extrabold text-ink">Service Location</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingSubmitAfterLoc(false);
                  setLocationModalOpen(true);
                }}
                className="rounded-full border border-pine-600 bg-white px-3 py-1 text-[11px] font-extrabold text-pine-700 transition hover:bg-pine-50"
              >
                {userLocation?.englishAddress ? 'Change Location' : 'Share Location'}
              </button>
            </div>
            {userLocation?.englishAddress ? (
              <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>You have shared your current location: {userLocation.englishAddress}</span>
              </p>
            ) : (
              <p className="mt-2 text-xs text-slate-600">
                No address shared yet — when you click Confirm &amp; Submit Booking, a popup will let you share GPS or enter your English street address.
              </p>
            )}
          </div>

          {/* Issue Description */}
          <div>
            <label className="mb-1.5 block text-xs font-extrabold text-ink">
              Issue Description *
            </label>
            <textarea
              rows={3}
              value={issueDescription}
              onChange={(e) => setIssueDescription(e.target.value)}
              placeholder="Describe what needs repair (e.g., kitchen sink tap dripping continuously, switch sparking)..."
              className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3.5 py-2.5 text-xs text-ink focus:border-pine-600 focus:outline-none"
            />
          </div>

          {/* Preferred Date & Time Slot */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <Calendar className="h-3.5 w-3.5 text-pine-700" />
                <span>Preferred Date *</span>
              </label>
              <input
                type="date"
                min={getTodayDateString()}
                value={preferredDate}
                onChange={(e) => setPreferredDate(e.target.value)}
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3.5 py-2 text-xs font-semibold text-ink focus:border-pine-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <Phone className="h-3.5 w-3.5 text-pine-700" />
                <span>Contact Phone *</span>
              </label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3.5 py-2 text-xs font-semibold text-ink focus:border-pine-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-ink">
              <Clock className="h-3.5 w-3.5 text-pine-700" />
              <span>Preferred Time Slot *</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {TIME_SLOTS.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setSelectedSlot(slot)}
                  className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                    selectedSlot === slot
                      ? 'border-pine-600 bg-pine-50 text-pine-900'
                      : 'border-[#DFDCD4] bg-white text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {slot}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Capped Additional Work */}
          {extraOptions.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-4">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <PlusCircle className="h-3.5 w-3.5 text-pine-700" />
                <span>Optional Additional Work (Transparent Rate Card)</span>
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {extraOptions.map((item) => {
                  const active = selectedExtras.includes(item.name);
                  return (
                    <label
                      key={item.name}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                        active
                          ? 'border-pine-500 bg-pine-50 font-bold text-pine-900'
                          : 'border-[#E5E2DA] bg-white text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleExtra(item.name)}
                          className="accent-pine-600"
                        />
                        {item.name}
                      </span>
                      <span className="font-extrabold">+₹{item.price}</span>
                    </label>
                  );
                })}
              </div>
              <input
                type="text"
                value={extraWorkNote}
                onChange={(e) => setExtraWorkNote(e.target.value)}
                placeholder="Optional note for extra tasks or tools needed..."
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs text-ink"
              />
            </div>
          )}

          {/* Mandatory Scope-Lock Agreement */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
            <input
              type="checkbox"
              checked={scopeAccepted}
              onChange={(e) => setScopeAccepted(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-pine-600"
            />
            <span>
              I confirm the Scope-Lock terms: the worker performs the booked scope cleanly, any extra spare parts are approved in-app at capped prices, and a unique 4-digit <strong>Start OTP</strong> secures job start.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-2xl bg-pine-600 py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
          >
            {submitting
              ? 'Creating Confirmed Booking...'
              : `Confirm & Submit Booking • ₹${finalTotal}`}
          </button>
        </form>

        {/* Right: Worker Summary + Price & OTP Security Summary */}
        <aside className="space-y-4 lg:col-span-5">
          {selectedWorker && (
            <div className="rounded-3xl border border-[#E5E2DA] bg-white p-5 shadow-sm space-y-3">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" /> Assigned Specialist Request
              </span>
              <div>
                <h2 className="text-lg font-extrabold text-ink">{selectedWorker.name}</h2>
                <p className="text-xs text-slate-500">
                  {selectedWorker.addressLabel || 'Verified Service Hub'}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs font-bold text-slate-700">
                <span className="inline-flex items-center gap-1 text-amber-600">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  {Number(selectedWorker.ratingAverage || 4.8).toFixed(1)}
                </span>
                <span>• {selectedWorker.completedJobsCount || 0} completed jobs</span>
              </div>
            </div>
          )}

          {selectedService && (
            <div className="rounded-3xl border border-[#E5E2DA] bg-white p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-extrabold text-ink">Transparent Escrow Breakdown</h3>
              <div className="space-y-2 border-b border-[#EFECE5] pb-3 text-xs">
                <div className="flex justify-between text-slate-700">
                  <span>{selectedService.title}</span>
                  <span className="font-bold text-ink">₹{basePrice}</span>
                </div>
                {extraCharge > 0 && (
                  <div className="flex justify-between text-slate-700">
                    <span>Selected Extra Tasks ({chosenExtras.length})</span>
                    <span className="font-bold text-ink">+₹{extraCharge}</span>
                  </div>
                )}
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Preventive Pro (15% OFF)</span>
                    <span>-₹{discount}</span>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">Total Escrow Value</span>
                <span className="text-2xl font-black text-pine-700">₹{finalTotal}</span>
              </div>

              <div className="rounded-2xl bg-pine-50/70 p-3.5 text-xs text-pine-950">
                <p className="flex items-center gap-1.5 font-extrabold">
                  <KeyRound className="h-4 w-4 text-pine-700" />
                  <span>Unique 4-Digit Start OTP Security</span>
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-pine-900">
                  Upon confirmation, a unique random 4-digit Start OTP is generated for your booking and displayed inside <strong>My Bookings</strong>. The worker must verify it in-app before starting work.
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>

      <PreBookingLocationModal
        open={locationModalOpen}
        initialLocation={userLocation}
        onClose={() => {
          setLocationModalOpen(false);
          setPendingSubmitAfterLoc(false);
        }}
        onConfirmLocation={handleLocationConfirmedFromModal}
      />
    </div>
  );
}
