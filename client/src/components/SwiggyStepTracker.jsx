import React from 'react';
import { Check, Clock, Navigation, Wrench, KeyRound, CheckCircle2 } from 'lucide-react';

const STEPS = [
  { key: 'REQUESTED', label: 'Confirmed', icon: Clock },
  { key: 'ASSIGNED', label: 'Assigned', icon: Check },
  { key: 'ARRIVED', label: 'On the Way', icon: Navigation },
  { key: 'IN_PROGRESS', label: 'In Progress', icon: Wrench },
  { key: 'COMPLETED', label: 'Completed', icon: CheckCircle2 },
];

function getStepIndex(status) {
  if (status === 'REQUESTED') return 0;
  if (status === 'ASSIGNED') return 1;
  if (status === 'ARRIVED') return 2;
  if (['IN_PROGRESS', 'ADDON_PENDING', 'OTP_DISPUTE_HOLD'].includes(status)) return 3;
  if (status === 'COMPLETED') return 4;
  return 0;
}

export default function SwiggyStepTracker({ booking }) {
  if (!booking) return null;
  if (booking.status === 'CANCELLED') {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-600">
        Booking Cancelled • Payment status: {booking.paymentStatus?.replace(/_/g, ' ') || 'Refunded'}
      </div>
    );
  }

  const activeIdx = getStepIndex(booking.status);

  return (
    <div className="rounded-2xl border border-[#EAE7DF] bg-[#FAF9F6] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-extrabold text-ink">
          Live Repair Tracker
        </span>
        {booking.otpPlainForOwner && ['REQUESTED', 'ASSIGNED', 'ARRIVED'].includes(booking.status) ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-2.5 py-0.5 font-bold text-pine-800 border border-pine-200">
            <KeyRound className="h-3 w-3" /> Start OTP: <strong className="font-mono tracking-widest">{booking.otpPlainForOwner}</strong>
          </span>
        ) : booking.status === 'COMPLETED' && booking.paymentMethod && booking.paymentMethod !== 'PENDING' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
            Paid via {booking.paymentMethod === 'ONLINE_QR' ? 'Online UPI QR' : 'Cash'}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {STEPS.map((step, idx) => {
          const Icon = step.icon;
          const reached = idx <= activeIdx;
          const current = idx === activeIdx;
          return (
            <div key={step.key} className="flex flex-col items-center text-center">
              <div
                className={`flex h-7 w-7 items-center justify-center rounded-full border text-[11px] transition sm:h-8 sm:w-8 ${
                  reached
                    ? 'border-pine-600 bg-pine-600 text-white shadow-sm'
                    : 'border-[#DFDCD4] bg-white text-slate-400'
                } ${current ? 'ring-4 ring-pine-600/20' : ''}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>
              <span
                className={`mt-1.5 text-[10px] leading-tight sm:text-[11px] ${
                  reached ? 'font-extrabold text-pine-900' : 'font-medium text-slate-400'
                }`}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
