import React from 'react';
import { X, ShieldCheck, Lock, Camera, MapPin, Wrench, AlertTriangle, ArrowRight } from 'lucide-react';

export default function BlueprintModal({ open, onClose }) {
  if (!open) return null;

  const safeguards = [
    {
      icon: Lock,
      title: '1. Indian Scope-Lock Shield',
      problem: 'Customers pay for one small repair and demand free extra tasks at the doorstep.',
      solution:
        'Before booking, customers must review Included vs. Strictly Excluded tasks and tick a mandatory Scope-Lock box. Workers also see a bold red warning reminding them to stick strictly to the booked task.',
    },
    {
      icon: Wrench,
      title: '2. In-App Capped Spare Parts Card',
      problem: 'Workers ask for random cash for spare parts mid-repair, causing doorstep arguments.',
      solution:
        'Workers can only select parts from an Admin-capped ₹ price list inside the app. Customers receive a live HTTP REST approval prompt to Approve or Reject before any amount is added to escrow.',
    },
    {
      icon: MapPin,
      title: '3. Geofence Arrival & Atomic Job Lock',
      problem: 'Workers tap "Arrived" from kilometers away, or two workers claim the same booking.',
      solution:
        'MongoDB atomic findOneAndUpdate locks the job to the first clicker. Marking arrival validates Haversine distance <= 100m (with a "Pretend I Am at the Door" button for laptop testing).',
    },
    {
      icon: Camera,
      title: '4. Dual-Proof Photos & 4-Digit Secret Code',
      problem: 'Customers blame workers for pre-existing damage, or workers close incomplete jobs.',
      solution:
        'Payment stays in escrow until the worker uploads a Before Photo (to start), an After Photo, AND enters the 4-digit Secret Code visible only on the homeowner’s screen.',
    },
    {
      icon: AlertTriangle,
      title: '5. Secret Code Hostage & Revenge-Rating Shield',
      problem: 'Angry customers withhold the 4-digit code or leave 1-star ratings when refused free extra work.',
      solution:
        'Workers upload the After Photo and trigger "Customer Refusing Secret Code". Payment pauses for Manager side-by-side photo audit, and any < 3★ rating during a dispute is auto-quarantined.',
    },
    {
      icon: ShieldCheck,
      title: '6. KYC Gate & Preventive Pro Plan',
      problem: 'Unverified technicians cause 35% repeat failures; households lack repair logs.',
      solution:
        'Newly registered technicians cannot accept jobs until Manager approves KYC. Homeowners on Monthly Home Care Plan get 15% off and a permanent repair log.',
    },
  ];

  const states = [
    'REQUESTED',
    'ASSIGNED',
    'ARRIVED',
    'IN_PROGRESS',
    'ADDON_PENDING',
    'COMPLETED / OTP_DISPUTE_HOLD',
  ];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-[#F7F6F2] p-6 shadow-2xl md:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-[#E3E0D8] pb-4">
          <div>
            <span className="inline-block rounded-full bg-pine-100 px-3 py-1 text-xs font-bold text-pine-700">
              Problem-Solution Blueprint
            </span>
            <h2 className="mt-2 text-2xl font-extrabold text-ink">
              How FixFlow Solves Real-World Home Repair Friction
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Built by Abhisek Kar, Arni Dubey & Divyanshu Banga • HTTP REST Polling + MongoDB 2dsphere + Escrow State Machine
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full bg-white p-2 text-slate-500 shadow-sm transition hover:bg-slate-100 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 rounded-2xl border border-[#E3E0D8] bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Controlled Booking State Machine
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {states.map((s, idx) => (
              <React.Fragment key={s}>
                <span className="rounded-xl bg-[#F2F0EA] px-3 py-1.5 font-mono text-xs font-bold text-ink">
                  {s}
                </span>
                {idx < states.length - 1 && <ArrowRight className="h-3.5 w-3.5 text-pine-600" />}
              </React.Fragment>
            ))}
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {safeguards.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="rounded-2xl border border-[#E3E0D8] bg-white p-4 shadow-sm">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pine-50 text-pine-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                </div>
                <p className="mt-2.5 text-xs text-rose-700">
                  <span className="font-bold">Problem:</span> {item.problem}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  <span className="font-bold text-pine-700">FixFlow Guardrail:</span> {item.solution}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-pine-700 p-4 text-white">
          <div className="text-xs">
            <p className="font-bold">Quick Teacher Walkthrough Tip:</p>
            <p className="text-pine-100">
              Book a Plumbing job as Homeowner → Switch to Plumber → Accept, Simulate Doorstep GPS, upload Before Photo → Request Spare Part → Switch back to Homeowner to Approve & copy the 4-digit Secret Code!
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-full bg-white px-5 py-2 text-xs font-bold text-pine-700 shadow-sm hover:bg-pine-50"
          >
            Got It, Start Testing
          </button>
        </div>
      </div>
    </div>
  );
}
