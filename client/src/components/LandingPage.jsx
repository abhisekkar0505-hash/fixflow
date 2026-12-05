import React, { useState } from 'react';
import {
  ArrowRight,
  ShieldCheck,
  Clock,
  MapPin,
  Lock,
  Camera,
  KeyRound,
  Wrench,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Sparkles,
  Zap,
  Snowflake,
  Hammer,
  UserCheck,
} from 'lucide-react';
import { TRADE_META, DEPARTMENTS_CATALOG } from '../api/client';

function TradeIcon({ tradeRole, className = 'h-5 w-5' }) {
  if (tradeRole === 'PLUMBING') return <Wrench className={className} />;
  if (tradeRole === 'ELECTRICAL') return <Zap className={className} />;
  if (tradeRole === 'APPLIANCE_HVAC') return <Snowflake className={className} />;
  if (tradeRole === 'CLEANING') return <Sparkles className={className} />;
  return <Hammer className={className} />;
}

export default function LandingPage({
  user,
  services,
  workers = [],
  tradeRules,
  activeBookingsCount = 0,
  onNavigate,
}) {
  const [heroTrade, setHeroTrade] = useState('ALL');

  const isPro = user?.subscriptionPlan === 'preventive_pro';
  const featuredServices = services.slice(0, 4);

  const problemStats = [
    {
      stat: '68%',
      label: 'Report Price Gouging',
      desc: 'Inflated emergency quotes solved with fixed upfront ₹ pricing & capped spare parts.',
      accent: 'text-terracotta-600 bg-terracotta-50',
    },
    {
      stat: '35%',
      label: 'Repeat Failure Rate',
      desc: 'Untrained workers eliminated via mandatory Manager KYC verification before job access.',
      accent: 'text-sky-700 bg-sky-50',
    },
    {
      stat: '72%',
      label: 'Scheduling Conflicts',
      desc: 'No-shows & double-bookings prevented with atomic first-click lock & live GPS map.',
      accent: 'text-amber-700 bg-amber-50',
    },
    {
      stat: '< 30m',
      label: 'Target Dispatch Speed',
      desc: 'Down from 4.2 hours using Jaipur 2dsphere Geo-Radar matching within 15km.',
      accent: 'text-pine-700 bg-pine-50',
    },
  ];

  const safeguards = [
    {
      icon: Lock,
      title: '1. Fixed ₹ Prices & Scope-Lock Agreement',
      text: 'Customers see exact fixed prices upfront and must tick a mandatory Included vs. Excluded agreement before booking—stopping free extra-work pressure.',
    },
    {
      icon: Wrench,
      title: '2. In-App Capped Spare Parts Rate Card',
      text: 'Workers never ask for arbitrary cash at the door. Spare parts are picked from an Admin-capped price card and require instant customer approval in-app.',
    },
    {
      icon: MapPin,
      title: '3. Geofence Arrival Gate & Atomic Lock',
      text: 'Only the first worker who clicks Accept gets the job. Workers cannot press "I Have Arrived" until GPS confirms they are within 100m of the house.',
    },
    {
      icon: Camera,
      title: '4. Mandatory Before & After Photo Proof',
      text: 'Before Photo protects workers against false blame for pre-existing damage; After Photo + 4-digit Secret Code proves work completion before escrow release.',
    },
    {
      icon: KeyRound,
      title: '5. 4-Digit Secret Code Escrow Hold',
      text: 'Payment is held securely in escrow and only released when the worker enters the 4-digit Secret Code displayed exclusively on the customer’s screen.',
    },
    {
      icon: AlertTriangle,
      title: '6. Secret Code Hostage & Rating Shield',
      text: 'If an angry customer refuses the 4-digit code after being denied free extra work, the worker uploads After Proof to freeze escrow for Manager payout release and auto-quarantine <3★ revenge ratings.',
    },
  ];

  return (
    <div className="space-y-14 pb-12">
      {/* HERO SECTION — Nixtio-inspired warm architectural layout */}
      <section className="border-b border-[#E5E2DA] bg-white">
        <div className="mx-auto max-w-7xl px-4 py-10 md:py-14">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full bg-pine-50 px-3.5 py-1.5 text-xs font-extrabold text-pine-700">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Smart Home Maintenance & On-Demand Repair Platform • Jaipur</span>
              </div>

              <h1 className="mt-4 text-4xl font-black tracking-tight text-ink sm:text-5xl">
                Honest Home Repairs.{' '}
                <span className="text-pine-600">Fixed Prices. Zero Doorstep Arguments.</span>
              </h1>

              <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600">
                FixFlow connects homeowners with KYC-verified local specialists across{' '}
                <strong className="text-ink">Plumbing, Electrical, AC & Appliances, and Carpentry</strong>.
                Every booking is protected by strict trade boundaries, live GPS tracking, Before/After photo proof,
                escrow payment holds, and a 4-digit Secret Code.
              </p>

              {/* Quick-Start Service Discovery Bar (zero pre-defined location defaults!) */}
              <div className="mt-7 rounded-3xl border border-[#DFDCD4] bg-[#FAF9F6] p-3 shadow-sm">
                <div className="grid items-center gap-2.5 md:grid-cols-12">
                  <div className="rounded-2xl bg-white px-4 py-2.5 md:col-span-5 border border-[#ECE9E1]">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Specialist Trade
                    </p>
                    <select
                      value={heroTrade}
                      onChange={(e) => setHeroTrade(e.target.value)}
                      className="mt-0.5 w-full bg-transparent text-xs font-extrabold text-ink focus:outline-none"
                    >
                      <option value="ALL">All Verified Trades</option>
                      <option value="PLUMBING">🔧 Plumber</option>
                      <option value="ELECTRICAL">⚡ Electrician</option>
                      <option value="APPLIANCE_HVAC">❄️ AC &amp; Appliance</option>
                      <option value="CLEANING">✨ Deep Cleaning</option>
                      <option value="CARPENTRY">🪚 Carpenter</option>
                    </select>
                  </div>

                  <div className="md:col-span-4">
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(heroTrade === 'ALL' ? '/services' : `/services?trade=${encodeURIComponent(heroTrade)}`)
                      }
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-pine-600 px-5 py-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-700"
                    >
                      <span>Browse Workers &amp; Book</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="button"
                      onClick={() => onNavigate('/bookings')}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#DFDCD4] bg-white px-4 py-4 text-xs font-extrabold text-ink transition hover:border-pine-600 hover:bg-pine-50/40"
                    >
                      <span>My Bookings</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
                <button
                  type="button"
                  onClick={() => onNavigate('/how-it-works')}
                  className="inline-flex items-center gap-1.5 text-pine-700 underline decoration-pine-500/40 underline-offset-4 hover:text-pine-800"
                >
                  Read Complete System &amp; Rules Guide →
                </button>
                {activeBookingsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/bookings')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 font-bold text-amber-900"
                  >
                    <span className="h-2 w-2 animate-pulse rounded-full bg-amber-600" />
                    {activeBookingsCount} Live Active Booking(s) — Open Dashboard
                  </button>
                )}
              </div>
            </div>

            {/* Right Editorial Visual Card: Dual-Engine + Live Escrow Flow */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl border border-[#E5E2DA] bg-[#F7F6F2] p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-extrabold text-ink shadow-sm">
                    The Dual-Engine Model
                  </span>
                  <span className="rounded-full bg-pine-600 px-3 py-1 text-[11px] font-bold text-white">
                    Live Real-Time Sync
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="rounded-2xl bg-white p-4 border border-[#ECE9E1]">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-extrabold text-ink">1. Fixed-Rate On-Demand Dispatch</p>
                      <span className="text-xs font-black text-pine-700">From ₹299</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Exact ₹ price shown before booking with Included vs. Excluded scope lock.
                    </p>
                  </div>

                  <div className="rounded-2xl bg-white p-4 border border-[#ECE9E1]">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-extrabold text-ink">2. Preventive Pro Home Care Plan</p>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                        15% OFF
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Instant 15% savings on every service plus a permanent household repair log.
                    </p>
                  </div>

                  <div className="rounded-2xl bg-ink p-4 text-white">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-pine-100">
                      Verified Service Pipeline
                    </p>
                    <div className="mt-2 grid grid-cols-5 gap-1.5 text-center text-[10px] font-bold">
                      {['Request', 'Geo-Radar', 'Live GPS', 'Photo+OTP', 'Payout'].map((step, i) => (
                        <div key={step} className="rounded-xl bg-white/10 px-1.5 py-2">
                          <span className="block text-pine-100">0{i + 1}</span>
                          <span>{step}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* PROBLEM & IMPACT STATS STRIP (From Project PDF) */}
      <section className="mx-auto max-w-7xl px-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {problemStats.map((item) => (
            <div
              key={item.label}
              className="rounded-3xl border border-[#E5E2DA] bg-white p-5 shadow-sm"
            >
              <span className={`inline-block rounded-2xl px-3 py-1 text-2xl font-black ${item.accent}`}>
                {item.stat}
              </span>
              <h3 className="mt-3 text-sm font-extrabold text-ink">{item.label}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* BOOKING OPTION RIGHT ON THIS PAGE + LINK TO FULL BOOKING PAGE */}
      <section className="mx-auto max-w-7xl px-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="rounded-full bg-pine-50 px-3 py-1 text-xs font-bold text-pine-700">
              Instant Fixed-Price Booking
            </span>
            <h2 className="mt-2 text-2xl font-black text-ink md:text-3xl">
              Popular Home Repairs — Book Here or Open Full Booking Page
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Click <strong>Book Now</strong> on any service below to review Included vs. Excluded work, or open the full Booking & Live Map page for all 8 services.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/services')}
            className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-pine-700"
          >
            <span>Browse All Services &amp; Workers</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {featuredServices.map((service) => {
            const meta = TRADE_META[service.tradeRole];
            const finalPrice = isPro
              ? service.fixedPrice - Math.round(service.fixedPrice * 0.15)
              : service.fixedPrice;
            return (
              <div
                key={service._id}
                className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[#E5E2DA] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div>
                  <div className={`bg-gradient-to-br ${meta.accentBg} p-5`}>
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                      >
                        <TradeIcon tradeRole={service.tradeRole} className="h-3 w-3" />
                        {meta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        <Clock className="h-3 w-3 text-pine-600" /> ~{service.estimatedMins}m
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-extrabold text-ink">{service.title}</h3>
                  </div>

                  <div className="space-y-2 p-5 text-xs">
                    <p className="text-slate-600">{service.description}</p>
                    <p className="pt-1 font-bold text-emerald-700">✓ {service.includedTasks[0]}</p>
                    <p className="font-semibold text-rose-600">✕ {service.excludedTasks[0]}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#F0EEE8] bg-[#FAF9F6] px-5 py-3.5">
                  <div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-xl font-black text-ink">₹{finalPrice}</span>
                      {isPro && (
                        <span className="text-xs text-slate-400 line-through">₹{service.fixedPrice}</span>
                      )}
                    </div>
                    <p className="text-[10px] font-semibold text-pine-700">Fixed Escrow Price</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const matchedWorker = workers.find(
                        (w) => w.tradeRole === service.tradeRole && w.isVerified && w.isOnline
                      ) || workers.find((w) => w.tradeRole === service.tradeRole);
                      onNavigate(
                        `/book/${matchedWorker ? matchedWorker._id : 'any'}?serviceId=${encodeURIComponent(service._id)}`
                      );
                    }}
                    className="rounded-full bg-pine-600 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-pine-700"
                  >
                    Book Worker
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* THE FOUR SPECIALIST WORKER TYPES & THEIR STRICT RULES */}
      <section className="mx-auto max-w-7xl px-4">
        <div className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EFECE5] pb-5">
            <div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                Strict Trade Boundaries
              </span>
              <h2 className="mt-2 text-2xl font-black text-ink">
                Five Specialist Departments &amp; Strict Scope Boundaries
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Technicians only accept jobs inside their certified department. Click any department to jump directly to its fixed-price catalog.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {DEPARTMENTS_CATALOG.map((dept) => (
                <button
                  key={dept.slug}
                  onClick={() => onNavigate(dept.path)}
                  className="rounded-full border border-[#DFDCD4] bg-white px-3.5 py-1.5 text-xs font-bold text-ink hover:border-pine-600 hover:text-pine-700"
                >
                  {dept.shortName} →
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {tradeRules.map((rule) => {
              const meta = TRADE_META[rule.tradeRole] || TRADE_META.PLUMBING;
              const matchedDept = DEPARTMENTS_CATALOG.find((d) => d.tradeRole === rule.tradeRole);
              return (
                <div
                  key={rule.tradeRole}
                  className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white text-pine-700 shadow-sm">
                        <TradeIcon tradeRole={rule.tradeRole} className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-extrabold text-ink">{rule.label}</h3>
                        <p className="text-xs text-slate-500">{rule.tagline}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(matchedDept ? matchedDept.path : `/services?trade=${encodeURIComponent(rule.tradeRole)}`)
                      }
                      className={`rounded-full border px-3 py-1 text-[11px] font-bold transition hover:opacity-80 ${meta.badgeClass}`}
                    >
                      Explore {meta.short} →
                    </button>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl bg-emerald-50/80 p-3 text-xs">
                      <p className="font-extrabold text-emerald-900">✅ WILL Do</p>
                      <ul className="mt-1.5 space-y-1 text-emerald-950">
                        {rule.willDo.map((w) => (
                          <li key={w} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{w}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-xl bg-rose-50/80 p-3 text-xs">
                      <p className="font-extrabold text-rose-900">❌ Will NOT Do</p>
                      <ul className="mt-1.5 space-y-1 text-rose-950">
                        {rule.willNotDo.map((w) => (
                          <li key={w} className="flex items-start gap-1.5">
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                            <span>{w}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SIX REAL-WORLD SAFEGUARDS EXPLAINED */}
      <section className="mx-auto max-w-7xl px-4">
        <div className="text-center">
          <span className="rounded-full bg-pine-50 px-3 py-1 text-xs font-bold text-pine-700">
            Built-In Protections for Both Customers & Honest Workers
          </span>
          <h2 className="mt-2 text-2xl font-black text-ink md:text-3xl">
            How FixFlow Prevents Doorstep Scams & Disputes
          </h2>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {safeguards.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.title}
                className="rounded-3xl border border-[#E5E2DA] bg-white p-5 shadow-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-pine-50 text-pine-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-3 text-sm font-extrabold text-ink">{s.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{s.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ROLE WALKTHROUGH CTA */}
      <section className="mx-auto max-w-7xl px-4">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-3xl bg-[#131A22] p-7 text-white shadow-md md:p-9">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-500/20 px-3 py-1 text-xs font-bold text-pine-100">
              <UserCheck className="h-3.5 w-3.5" /> Interactive Live Multi-Role Platform
            </span>
            <h2 className="mt-2 text-2xl font-black">
              Try Every Role Live Without Passwords
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              Book a repair on the Booking Page, switch to Plumber or Electrician in the top bar to see the Geo-Radar alert pop up in real time, simulate doorstep GPS, upload Before/After photos, or audit disputes in the Manager Console.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/services')}
              className="rounded-full bg-pine-500 px-6 py-3 text-xs font-extrabold text-white transition hover:bg-pine-600"
            >
              Browse Services &amp; Workers →
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/bookings')}
              className="rounded-full border border-white/20 bg-white/10 px-6 py-3 text-xs font-extrabold text-white transition hover:bg-white/20"
            >
              View My Bookings
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
