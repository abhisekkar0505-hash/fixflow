import React from 'react';
import {
  ShieldCheck,
  KeyRound,
  MapPin,
  Users,
  ArrowRight,
  Lock,
  Sparkles,
  CheckCircle2,
  QrCode,
} from 'lucide-react';
import { DEPARTMENTS_CATALOG } from '../api/client';

export default function AboutPage({ onNavigate }) {
  const pillars = [
    {
      icon: Lock,
      title: 'Upfront Fixed Pricing',
      desc: 'Every repair shows an exact fixed ₹ fee, included checklist, and capped add-on rate card before you book — eliminating surprise quotes or doorstep haggling.',
      badge: 'Zero Surprise Quotes',
      accent: 'bg-emerald-50 text-emerald-700',
    },
    {
      icon: KeyRound,
      title: 'Unique Per-Booking OTP Security',
      desc: 'Each booking generates a cryptographically unique 4-digit Start OTP visible only to you. Workers cannot mark a job In Progress until you share that PIN.',
      badge: 'Customer-Gated Start',
      accent: 'bg-sky-50 text-sky-700',
    },
    {
      icon: MapPin,
      title: 'Live GPS Service Matching',
      desc: 'Swiggy/Zomato-style Nominatim reverse geocoding and draggable map pins calculate accurate technician distance, ETA, and real-time arrival verification.',
      badge: 'Verified Distance & ETA',
      accent: 'bg-amber-50 text-amber-800',
    },
    {
      icon: Users,
      title: 'Verified Department Specialists',
      desc: 'Dedicated KYC-verified teams strictly handle their own craft: Plumbing, Electrical, AC & Appliances, Deep Home Cleaning, and Carpentry.',
      badge: 'Strict Trade Scope',
      accent: 'bg-purple-50 text-purple-700',
    },
  ];

  const steps = [
    {
      num: '01',
      title: 'Select Location & Department',
      text: 'Pin your exact location via GPS or map drag and browse transparent services in Plumbing, Electrical, Appliances, Cleaning, or Carpentry.',
      icon: MapPin,
    },
    {
      num: '02',
      title: 'Book Instant Slot',
      text: 'See exact fixed pricing and realistic technician ETA within 15 km, then confirm immediately into your live step tracker.',
      icon: Sparkles,
    },
    {
      num: '03',
      title: 'Share Unique Start OTP',
      text: 'When your verified specialist arrives, verbally share your booking’s private 4-digit Start OTP so work officially enters In Progress.',
      icon: KeyRound,
    },
    {
      num: '04',
      title: 'Pay via Company QR or Cash',
      text: 'Once work finishes cleanly, settle via the official FixFlow Company UPI QR or Cash and receive an instant digital receipt.',
      icon: QrCode,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-6 sm:py-10">
      {/* Hero Mission Statement */}
      <section className="overflow-hidden rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm sm:p-10">
        <div className="max-w-3xl space-y-4">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-3.5 py-1 text-xs font-extrabold text-pine-700">
            <ShieldCheck className="h-4 w-4" /> About FixFlow HomeCare
          </span>
          <h1 className="text-3xl font-black tracking-tight text-ink sm:text-4xl">
            Eliminating Hidden Repair Charges &amp; Unverified Technicians
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
            FixFlow was built to replace chaotic phone calls, arbitrary cash quotes, and untrained doorstep handymen with a transparent, accountable platform. Created by <strong>Abhisek Kar</strong>, <strong>Arni Dubey</strong>, and <strong>Divyanshu Banga</strong>, FixFlow pairs Scope-Lock fixed pricing with cryptographic OTP verification and real-time location matching so homeowners and honest technicians both stay protected.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate?.('/departments/plumbing')}
              className="inline-flex items-center gap-2 rounded-2xl bg-pine-600 px-6 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-700"
            >
              Explore All 5 Departments <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.('/bookings')}
              className="inline-flex items-center gap-2 rounded-2xl border border-[#DFDCD4] bg-[#FAF9F6] px-5 py-3 text-sm font-bold text-ink hover:bg-slate-100"
            >
              View Live Bookings
            </button>
          </div>
        </div>
      </section>

      {/* 4 Core Pillars */}
      <section className="space-y-5">
        <div>
          <h2 className="text-2xl font-extrabold text-ink">4 Core Trust Pillars</h2>
          <p className="text-xs text-slate-500 sm:text-sm">
            Designed into our backend API, database authorization, and doorstep workflow.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {pillars.map((p) => {
            const Icon = p.icon;
            return (
              <div
                key={p.title}
                className="flex flex-col justify-between rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm"
              >
                <div>
                  <div className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl ${p.accent}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="mt-4 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
                    {p.badge}
                  </span>
                  <h3 className="mt-2 text-lg font-extrabold text-ink">{p.title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{p.desc}</p>
                </div>
                <div className="mt-4 flex items-center gap-1.5 border-t border-[#F0EEE8] pt-3 text-[11px] font-bold text-pine-700">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Enforced in Production
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4-Step How FixFlow Works Visual Flow */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFECE5] pb-4">
          <div>
            <h2 className="text-2xl font-extrabold text-ink">How FixFlow Works in 4 Simple Steps</h2>
            <p className="text-xs text-slate-500">From pinning your address to digital QR or Cash settlement</p>
          </div>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {steps.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.num} className="relative rounded-2xl border border-[#EAE7DF] bg-[#FAF9F6] p-5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-2xl font-black text-pine-700/40">{s.num}</span>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-pine-700 shadow-sm">
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <h3 className="mt-3 text-base font-extrabold text-ink">{s.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{s.text}</p>
              </div>
            );
          })}
        </div>

        {/* Quick Department Jumper */}
        <div className="mt-8 rounded-2xl bg-ink p-6 text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-lg font-extrabold">Ready to Book a Verified Specialist?</h3>
              <p className="text-xs text-slate-300">
                Jump directly into any of our 5 service departments below.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {DEPARTMENTS_CATALOG.map((dept) => (
                <button
                  key={dept.slug}
                  type="button"
                  onClick={() => onNavigate?.(dept.path)}
                  className="rounded-full bg-white/10 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-pine-600"
                >
                  {dept.shortName}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
