import React, { useState } from 'react';
import {
  Clock,
  CheckCircle2,
  XCircle,
  KeyRound,
  MapPin,
  RotateCcw,
  Eye,
  UserCheck,
  AlertTriangle,
  History,
  PlusCircle,
} from 'lucide-react';
import { apiRequest, API_BASE } from '../api/client';

const STATUS_BADGE_MAP = {
  REQUESTED: { label: 'Pending', cls: 'bg-amber-100 text-amber-900 border-amber-200' },
  ASSIGNED: { label: 'Worker Assigned', cls: 'bg-sky-100 text-sky-900 border-sky-200' },
  ARRIVED: { label: 'On The Way / At Door', cls: 'bg-indigo-100 text-indigo-900 border-indigo-200' },
  IN_PROGRESS: { label: 'In Progress', cls: 'bg-purple-100 text-purple-900 border-purple-200' },
  ADDON_PENDING: { label: 'In Progress (Quote Pending)', cls: 'bg-orange-100 text-orange-900 border-orange-200' },
  COMPLETED: { label: 'Completed', cls: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-slate-200 text-slate-700 border-slate-300' },
  OTP_DISPUTE_HOLD: { label: 'Dispute Hold', cls: 'bg-rose-100 text-rose-900 border-rose-200' },
};

export default function BookingHistoryPage({
  user,
  bookings = [],
  onRefresh,
  onBookAgain,
  onOpenActiveTracker,
  notify,
  navigate,
}) {
  const [filter, setFilter] = useState('ALL');
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);

  if (!user || user.role !== 'homeowner') {
    return (
      <div className="mx-auto max-w-3xl rounded-3xl border border-[#E5E2DA] bg-white p-8 text-center shadow-sm">
        <History className="mx-auto h-10 w-10 text-pine-600" />
        <h2 className="mt-3 text-xl font-extrabold text-ink">My Booking History</h2>
        <p className="mt-1 text-sm text-slate-600">
          Please sign in as a customer / homeowner to view your booking history and secret OTP codes.
        </p>
      </div>
    );
  }

  const filtered = bookings.filter((b) => {
    if (filter === 'ACTIVE') {
      return ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING', 'OTP_DISPUTE_HOLD'].includes(b.status);
    }
    if (filter === 'COMPLETED') return b.status === 'COMPLETED';
    if (filter === 'CANCELLED') return b.status === 'CANCELLED';
    return true;
  });

  async function handleCancelBooking(bookingId) {
    setCancellingId(bookingId);
    try {
      await apiRequest(`/api/bookings/${bookingId}/cancel`, { method: 'PATCH' });
      notify?.('Booking cancelled, escrow refunded, and live location + OTP stopped.');
      if (selectedBooking?._id === bookingId) setSelectedBooking(null);
      await onRefresh?.();
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-3 py-1 text-xs font-extrabold text-pine-700">
            <History className="h-3.5 w-3.5" /> Persistent Account Records
          </span>
          <h1 className="mt-2 text-2xl font-extrabold text-ink sm:text-3xl">My Booking History</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Track current repairs, inspect secret completion OTPs for active bookings, view past receipts, or re-book any issue anytime.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigate?.('/custom-problem')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-pine-600 px-3.5 py-2 text-xs font-bold text-pine-700 hover:bg-pine-50"
          >
            <PlusCircle className="h-3.5 w-3.5" /> Report Custom Problem
          </button>
          <button
            type="button"
            onClick={() => navigate?.('/book')}
            className="rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white hover:bg-pine-700"
          >
            Book Another Service
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'ALL', label: `All Bookings (${bookings.length})` },
          {
            key: 'ACTIVE',
            label: `Active (${
              bookings.filter((b) =>
                ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING', 'OTP_DISPUTE_HOLD'].includes(b.status)
              ).length
            })`,
          },
          { key: 'COMPLETED', label: `Completed (${bookings.filter((b) => b.status === 'COMPLETED').length})` },
          { key: 'CANCELLED', label: `Cancelled (${bookings.filter((b) => b.status === 'CANCELLED').length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`rounded-full px-4 py-1.5 text-xs font-extrabold transition ${
              filter === tab.key
                ? 'bg-ink text-white shadow-sm'
                : 'border border-[#E5E2DA] bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#DFDCD4] bg-white p-10 text-center">
          <Clock className="mx-auto h-9 w-9 text-slate-400" />
          <p className="mt-3 text-sm font-bold text-ink">No bookings in this view yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Book a catalog repair or submit a Custom Problem — every booking is saved permanently in your history.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filtered.map((b) => {
            const st = STATUS_BADGE_MAP[b.status] || { label: b.status, cls: 'bg-slate-100 text-slate-800' };
            const title = b.isCustom ? b.customTitle : b.serviceId?.title || 'Home Repair Service';
            const isActive = ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'].includes(b.status);

            return (
              <div
                key={b._id}
                className="rounded-3xl border border-[#E5E2DA] bg-white p-5 shadow-sm transition hover:border-pine-200"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-500">
                        ID: #{String(b._id).slice(-8).toUpperCase()}
                      </span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${st.cls}`}>
                        {st.label}
                      </span>
                      {b.isCustom && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                          Custom Problem
                        </span>
                      )}
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                        {b.tradeRole}
                      </span>
                    </div>

                    <h3 className="text-lg font-extrabold text-ink">{title}</h3>

                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        Booked: {new Date(b.createdAt).toLocaleString()}
                      </span>
                      {b.completedAt && (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Completed: {new Date(b.completedAt).toLocaleString()}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        {b.serviceLocation?.address || 'Confirmed address'}
                      </span>
                    </div>

                    {b.technicianId ? (
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-pine-800">
                        <UserCheck className="h-3.5 w-3.5" />
                        Assigned Worker: {b.technicianId.name} (⭐ {b.technicianId.ratingAverage})
                      </p>
                    ) : b.status === 'REQUESTED' ? (
                      <p className="text-xs text-amber-700">Awaiting nearby verified worker acceptance...</p>
                    ) : null}
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="text-right">
                      <span className="text-xl font-extrabold text-ink">₹{b.totalAmount}</span>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {b.paymentStatus === 'PAID_ONLINE_QR'
                          ? 'Paid via FixFlow Company QR'
                          : b.paymentStatus === 'PAID_CASH'
                          ? 'Paid via Cash Collection'
                          : b.paymentStatus === 'RELEASED_TO_TECH'
                          ? 'Paid to Worker'
                          : b.paymentStatus === 'REFUNDED'
                          ? 'Escrow Refunded'
                          : 'Upfront Escrow Lock'}
                      </p>
                    </div>

                    {isActive && b.otpPlainForOwner ? (
                      <div className="inline-flex items-center gap-2 rounded-xl border border-pine-200 bg-pine-50 px-3 py-1.5">
                        <KeyRound className="h-3.5 w-3.5 text-pine-700" />
                        <span className="text-[11px] font-bold text-pine-900">Your Start OTP:</span>
                        <span className="font-mono text-sm font-black tracking-widest text-pine-800">
                          {b.otpPlainForOwner}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-400">
                        {b.status === 'COMPLETED' || b.status === 'CANCELLED'
                          ? 'OTP invalidated after finish'
                          : 'OTP available while active'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Extra work or Pending quote highlight */}
                {(b.requestedExtraWork?.length > 0 || b.extraWorkNote || b.pendingAddOn) && (
                  <div className="mt-3 rounded-2xl border border-[#EAE7DF] bg-[#FAF9F6] px-4 py-2.5 text-xs text-slate-700">
                    {b.requestedExtraWork?.length > 0 && (
                      <p>
                        <strong>Additional Work Included:</strong>{' '}
                        {b.requestedExtraWork.map((e) => `${e.name} (+₹${e.price})`).join(', ')}
                      </p>
                    )}
                    {b.extraWorkNote && (
                      <p className="mt-0.5">
                        <strong>Extra Note:</strong> {b.extraWorkNote}
                      </p>
                    )}
                    {b.pendingAddOn && (
                      <p className="mt-1 flex items-center gap-1 font-bold text-orange-800">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Worker proposed additional charge: {b.pendingAddOn.name} (+₹{b.pendingAddOn.price}) — respond in Live Tracker.
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F1EFE9] pt-3">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedBooking(b)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFDCD4] bg-white px-3.5 py-1.5 text-xs font-bold text-ink hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" /> View Details
                    </button>
                    {isActive && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenActiveTracker?.();
                          navigate?.('/book');
                        }}
                        className="rounded-xl bg-pine-50 px-3.5 py-1.5 text-xs font-extrabold text-pine-700 hover:bg-pine-100"
                      >
                        Open Live Tracker
                      </button>
                    )}
                    {['REQUESTED', 'ASSIGNED'].includes(b.status) && (
                      <button
                        type="button"
                        disabled={cancellingId === b._id}
                        onClick={() => handleCancelBooking(b._id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        {cancellingId === b._id ? 'Cancelling...' : 'Cancel Booking'}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onBookAgain?.(b)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-1.5 text-xs font-extrabold text-white hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Book This Again
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detailed Modal */}
      {selectedBooking && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#EFECE5] pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-slate-500">
                  Booking #{selectedBooking._id}
                </p>
                <h3 className="text-xl font-extrabold text-ink">
                  {selectedBooking.isCustom
                    ? selectedBooking.customTitle
                    : selectedBooking.serviceId?.title || 'Repair Booking'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 rounded-2xl border border-[#EAE7DF] bg-[#FAF9F6] p-4 sm:grid-cols-2">
                <div>
                  <p className="font-bold text-slate-500">Status</p>
                  <p className="mt-0.5 font-extrabold text-ink">
                    {STATUS_BADGE_MAP[selectedBooking.status]?.label || selectedBooking.status}
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-500">Location / Address</p>
                  <p className="mt-0.5 font-semibold text-ink">
                    {selectedBooking.serviceLocation?.address}
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-500">Assigned Worker</p>
                  <p className="mt-0.5 font-semibold text-ink">
                    {selectedBooking.technicianId?.name || 'Pending assignment'}
                  </p>
                </div>
                <div>
                  <p className="font-bold text-slate-500">Secret Completion OTP</p>
                  <p className="mt-0.5 font-mono text-sm font-black text-pine-700">
                    {selectedBooking.otpPlainForOwner
                      ? `${selectedBooking.otpPlainForOwner} (Share verbally only after completion)`
                      : 'Unavailable / Invalidated'}
                  </p>
                </div>
              </div>

              {selectedBooking.isCustom && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
                  <p className="font-extrabold text-amber-950">Custom Problem Description</p>
                  <p className="mt-1 text-slate-800">{selectedBooking.customDescription}</p>
                  {selectedBooking.additionalInstructions && (
                    <p className="mt-2 text-slate-700">
                      <strong>Instructions:</strong> {selectedBooking.additionalInstructions}
                    </p>
                  )}
                  {selectedBooking.customPhotoUrls?.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {selectedBooking.customPhotoUrls.map((url) => (
                        <img
                          key={url}
                          src={`${API_BASE}${url}`}
                          alt="Uploaded issue"
                          className="h-20 w-24 rounded-xl border border-amber-200 object-cover"
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Price Breakdown */}
              <div className="rounded-2xl border border-[#EAE7DF] bg-white p-4 space-y-1.5">
                <p className="font-extrabold text-ink">Itemized Price Breakdown</p>
                <div className="flex justify-between text-slate-600">
                  <span>Main Service / Visit Base Fee</span>
                  <span>₹{selectedBooking.basePrice}</span>
                </div>
                {selectedBooking.extraWorkCharge > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Selected Additional Work</span>
                    <span>+₹{selectedBooking.extraWorkCharge}</span>
                  </div>
                )}
                {selectedBooking.approvedAddOns?.map((a, idx) => (
                  <div key={`${a.name}-${idx}`} className="flex justify-between text-slate-600">
                    <span>Approved On-Site Part / Quote: {a.name}</span>
                    <span>+₹{a.price}</span>
                  </div>
                ))}
                {selectedBooking.discountAmount > 0 && (
                  <div className="flex justify-between font-bold text-pine-700">
                    <span>Preventive Pro Discount (15%)</span>
                    <span>-₹{selectedBooking.discountAmount}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#EAE7DF] pt-2 text-sm font-extrabold text-ink">
                  <span>Total Amount</span>
                  <span>₹{selectedBooking.totalAmount}</span>
                </div>
              </div>

              {/* Timeline */}
              {selectedBooking.timeline?.length > 0 && (
                <div className="rounded-2xl border border-[#EAE7DF] bg-[#FAF9F6] p-4">
                  <p className="mb-2 font-extrabold text-ink">Audit Timeline</p>
                  <ul className="space-y-1.5">
                    {selectedBooking.timeline.map((t, i) => (
                      <li key={i} className="flex justify-between gap-3 text-[11px] text-slate-700">
                        <span>• {t.label}</span>
                        <span className="shrink-0 font-mono text-slate-400">
                          {new Date(t.at).toLocaleString()}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
