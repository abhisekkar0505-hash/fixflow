import React, { useState, useEffect } from 'react';
import { XCircle, Check, ShieldCheck } from 'lucide-react';
import { apiRequest, JAIPUR_NEIGHBORHOODS } from '../api/client';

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
  const [customAddress, setCustomAddress] = useState('B-42, Malviya Nagar, Jaipur');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!service) return;
    setScopeChecked(false);
    const addr = user?.addressLabel || JAIPUR_NEIGHBORHOODS[0].label;
    setCustomAddress(addr);
    const idx = JAIPUR_NEIGHBORHOODS.findIndex((n) => n.label === addr);
    setSelectedLocIdx(idx >= 0 ? idx : 0);
  }, [service, user?.addressLabel]);

  if (!service) return null;

  const isPro = user?.subscriptionPlan === 'preventive_pro';
  const discount = isPro ? Math.round(service.fixedPrice * 0.15) : 0;
  const finalTotal = service.fixedPrice - discount;

  async function handleConfirmBooking(e) {
    e.preventDefault();
    if (!scopeChecked) return;

    if (!user || user.role !== 'homeowner') {
      onRequireHomeowner?.();
      return;
    }

    setSubmitting(true);
    try {
      const preset = JAIPUR_NEIGHBORHOODS[selectedLocIdx] || JAIPUR_NEIGHBORHOODS[0];
      const res = await apiRequest('/api/bookings', {
        method: 'POST',
        body: {
          serviceId: service._id,
          address: customAddress || preset.label,
          lat: preset.lat,
          lng: preset.lng,
          scopeAccepted: true,
        },
      });
      notify?.(
        `Booking confirmed! ₹${finalTotal} held safely in escrow. Alerted ${res.matchedTechniciansCount} verified nearby worker(s).`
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
              <ShieldCheck className="h-3.5 w-3.5" /> Mandatory Scope-Lock Review
            </span>
            <h3 className="mt-2 text-xl font-extrabold text-ink">{service.title}</h3>
            <p className="text-xs text-slate-500">
              Review exact work boundaries before locking your payment into safe escrow.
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

          {/* Capped Spare Parts Preview */}
          {service.allowedAddOns?.length > 0 && (
            <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-3.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                Approved Spare Parts Rate Card (Only if needed — requires your live approval)
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {service.allowedAddOns.map((a) => (
                  <span
                    key={a.name}
                    className="rounded-full border border-[#DFDCD4] bg-white px-3 py-1 text-[11px] font-semibold text-ink"
                  >
                    {a.name}: <strong>₹{a.price}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Jaipur Neighborhood & Address */}
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Jaipur Area (GPS Pin)
              </label>
              <select
                value={selectedLocIdx}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  setSelectedLocIdx(idx);
                  setCustomAddress(JAIPUR_NEIGHBORHOODS[idx].label);
                }}
                className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs font-semibold"
              >
                {JAIPUR_NEIGHBORHOODS.map((n, idx) => (
                  <option key={n.label} value={idx}>
                    {n.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Doorstep Address Note
              </label>
              <input
                required
                value={customAddress}
                onChange={(e) => setCustomAddress(e.target.value)}
                className="w-full rounded-xl border border-[#DFDCD4] px-3 py-2 text-xs"
              />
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
              disabled={!scopeChecked || submitting}
              className="rounded-2xl bg-pine-600 px-6 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {submitting
                ? 'Dispatching...'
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
