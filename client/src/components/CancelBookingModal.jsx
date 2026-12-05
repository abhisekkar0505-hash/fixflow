import React, { useState } from 'react';
import { AlertTriangle, X, XCircle } from 'lucide-react';

const CANCEL_REASONS = [
  'Schedule conflict',
  'Issue resolved',
  'Booked wrong service or worker',
  'Found another technician',
  'Other',
];

export default function CancelBookingModal({
  booking,
  busy = false,
  error = '',
  onClose,
  onConfirm,
}) {
  const [selectedReason, setSelectedReason] = useState(CANCEL_REASONS[0]);
  const [customNote, setCustomNote] = useState('');

  if (!booking) return null;

  const finalReason =
    selectedReason === 'Other'
      ? customNote.trim() || 'Other customer reason'
      : selectedReason;

  const title = booking.isCustom
    ? booking.customTitle
    : booking.serviceId?.title || booking.serviceTitle || 'Service Booking';

  return (
    <div className="fixed inset-0 z-[145] flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-4">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-6 shadow-2xl md:rounded-3xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#EFECE5] pb-3.5">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-700">
              <AlertTriangle className="h-3 w-3" /> Confirm Cancellation
            </span>
            <h2 className="mt-1.5 text-lg font-black text-ink">Cancel Booking?</h2>
            <p className="text-xs text-slate-500">
              {booking.bookingCode || `#${String(booking._id || '').slice(-6).toUpperCase()}`} • {title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
            aria-label="Close cancel modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <p className="text-xs font-bold text-ink">Select a reason for cancelling:</p>
          <div className="space-y-2">
            {CANCEL_REASONS.map((reason) => (
              <label
                key={reason}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                  selectedReason === reason
                    ? 'border-rose-400 bg-rose-50/70 text-rose-950'
                    : 'border-[#E5E2DA] bg-[#FAF9F6] text-slate-700 hover:border-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="cancel-reason"
                  checked={selectedReason === reason}
                  onChange={() => setSelectedReason(reason)}
                  className="accent-rose-600"
                />
                <span>{reason}</span>
              </label>
            ))}
          </div>

          {selectedReason === 'Other' && (
            <input
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Write brief reason (optional)..."
              className="w-full rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs text-ink focus:border-rose-500 focus:outline-none"
            />
          )}

          {error && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="flex-1 rounded-xl border border-[#DFDCD4] bg-white py-2.5 text-xs font-extrabold text-ink transition hover:bg-slate-50"
            >
              Keep Booking
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirm?.(booking, finalReason)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>{busy ? 'Cancelling...' : 'Confirm Cancel'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
