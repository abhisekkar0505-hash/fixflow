import React from 'react';
import {
  ArrowRight,
  ShieldCheck,
  Lock,
  Wrench,
  MapPin,
  Camera,
  KeyRound,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Users,
} from 'lucide-react';
import { TRADE_META } from '../api/client';

export default function HowItWorksPage({ tradeRules, onNavigate }) {
  const states = [
    { name: 'REQUESTED', desc: 'Escrow held + Geo-Radar alerts sent to verified online workers within 15km' },
    { name: 'ASSIGNED', desc: 'First worker locks job atomically via MongoDB findOneAndUpdate' },
    { name: 'ARRIVED', desc: 'Haversine geofence verifies worker is <= 100m from doorstep' },
    { name: 'IN_PROGRESS', desc: 'Mandatory Before Photo uploaded — worker starts repair' },
    { name: 'ADDON_PENDING', desc: 'Optional fixed-price spare part awaiting live customer approval' },
    { name: 'COMPLETED / OTP_DISPUTE_HOLD', desc: 'After Photo + 4-digit Secret Code releases payout (or escalates dispute)' },
  ];

  const views = [
    {
      role: 'Homeowner View',
      who: 'Homeowner (Pro) or Homeowner (Standard)',
      bullets: [
        'Compare fixed ₹ prices across 8 services and toggle 15% OFF Monthly Home Care Plan.',
        'Tick the mandatory Scope-Lock Included vs. Excluded checkbox before booking.',
        'Watch the worker move live on OpenStreetMap, view your 4-digit Secret Code, approve/reject spare parts, and chat.',
      ],
      cta: 'Open Booking & Tracker',
      path: '/book',
    },
    {
      role: 'Worker Field View',
      who: 'Plumber, Electrician, AC Repairer, or Carpenter',
      bullets: [
        'Toggle Online/Offline and receive instant Geo-Radar job alerts matching your trade only.',
        'See a bold red Scope-Lock warning banner reminding you not to perform free extra work.',
        'Simulate doorstep GPS, upload Before & After photos, request capped spare parts, or report Secret Code refusal.',
      ],
      cta: 'Use Teacher Bar → Plumber / Electrician',
      path: '/worker',
    },
    {
      role: 'Manager Control Center',
      who: 'FixFlow Manager',
      bullets: [
        'Verify newly registered technicians (KYC gate) before they can accept any customer job.',
        'Audit Before & After photos side-by-side when a worker reports a Secret Code dispute.',
        'Release frozen escrow payouts to honest workers while keeping unfair <3★ ratings quarantined.',
      ],
      cta: 'Use Teacher Bar → Admin Evaluator',
      path: '/admin',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8">
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-7 shadow-sm md:p-10">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-3.5 py-1 text-xs font-bold text-pine-700">
          <ShieldCheck className="h-4 w-4" /> Complete System Guide & Architecture
        </span>
        <h1 className="mt-3 text-3xl font-black text-ink md:text-4xl">
          How FixFlow Works — Every Rule, Safeguard & Live Workflow Explained
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          FixFlow was designed by <strong>Abhisek Kar, Arni Dubey, and Divyanshu Banga</strong> to fix the four root failures of traditional home repair: emergency overcharging (68%), repeat failures from unverified labor (35%), scheduling delays (72% / 4.2 hrs avg), and doorstep disputes over extra unpaid work or spare parts.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            onClick={() => onNavigate('/book')}
            className="inline-flex items-center gap-2 rounded-full bg-pine-600 px-6 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-pine-700"
          >
            <span>Try Booking a Repair Now</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            onClick={() => onNavigate('/')}
            className="rounded-full border border-[#DFDCD4] px-6 py-3 text-xs font-bold text-ink hover:bg-[#FAF9F6]"
          >
            Back to Home Overview
          </button>
        </div>
      </section>

      {/* STATE MACHINE PIPELINE */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm md:p-8">
        <h2 className="text-xl font-black text-ink">Controlled Booking State Machine (HTTP REST &amp; Live Polling)</h2>
        <p className="mt-1 text-xs text-slate-500">
          Every transition is enforced by backend validation and broadcast immediately to Customer, Worker, and Manager screens.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {states.map((s, idx) => (
            <div key={s.name} className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-black text-pine-700">{s.name}</span>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-slate-500">
                  Stage 0{idx + 1}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* THREE ROLES EXPLAINED */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-pine-600" />
          <h2 className="text-xl font-black text-ink">Three Dedicated Portals</h2>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {views.map((v) => (
            <div
              key={v.role}
              className="flex flex-col justify-between rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm"
            >
              <div>
                <span className="rounded-full bg-pine-50 px-3 py-1 text-[11px] font-bold text-pine-700">
                  {v.who}
                </span>
                <h3 className="mt-3 text-lg font-extrabold text-ink">{v.role}</h3>
                <ul className="mt-3 space-y-2 text-xs text-slate-600">
                  {v.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-pine-600" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                onClick={() => onNavigate(v.path)}
                className="mt-5 w-full rounded-2xl bg-[#FAF9F6] py-2.5 text-xs font-extrabold text-ink border border-[#E5E2DA] hover:bg-pine-50 hover:text-pine-700"
              >
                {v.cta}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* COMPLETE 4-TRADE RULEBOOK */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm md:p-8">
        <h2 className="text-xl font-black text-ink">Strict Scope Rulebook Across All 4 Trades</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {tradeRules.map((rule) => {
            const meta = TRADE_META[rule.tradeRole];
            return (
              <div key={rule.tradeRole} className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-extrabold text-ink">{rule.label}</h3>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}>
                    {rule.tradeRole}
                  </span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 text-xs">
                  <div className="rounded-xl bg-white p-3">
                    <p className="font-extrabold text-emerald-700">✅ Authorized</p>
                    <ul className="mt-1.5 space-y-1 text-slate-700">
                      {rule.willDo.map((d) => (
                        <li key={d} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl bg-white p-3">
                    <p className="font-extrabold text-rose-700">❌ Excluded</p>
                    <ul className="mt-1.5 space-y-1 text-slate-700">
                      {rule.willNotDo.map((d) => (
                        <li key={d} className="flex items-start gap-1.5">
                          <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-rose-600" />
                          <span>{d}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* TECH STACK SUMMARY */}
      <section className="grid gap-4 rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: Lock, title: 'JWT & Bcrypt Security', desc: '4-digit OTP is bcrypt-hashed in DB; plain OTP is sent only to the booking owner.' },
          { icon: MapPin, title: 'MongoDB 2dsphere Geo', desc: 'Strict [lng, lat] indexing powers 15km Geo-Radar matching & 100m Haversine arrival checks.' },
          { icon: Camera, title: 'Multer Disk Photo Vault', desc: 'Before/After proof images saved permanently to /server/uploads with URLs in MongoDB.' },
          { icon: KeyRound, title: 'HTTP REST + 3s Polling', desc: 'Standard GET, POST, PATCH, and DELETE REST endpoints synced live across Customer and Worker views.' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="rounded-2xl bg-[#FAF9F6] p-4">
              <Icon className="h-5 w-5 text-pine-600" />
              <h3 className="mt-2 text-sm font-extrabold text-ink">{item.title}</h3>
              <p className="mt-1 text-xs text-slate-600">{item.desc}</p>
            </div>
          );
        })}
      </section>
    </div>
  );
}
