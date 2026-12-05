import React, { useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  Star,
  ShieldCheck,
  SlidersHorizontal,
  ArrowRight,
  X,
  Wrench,
  Zap,
  Snowflake,
  Sparkles,
  Hammer,
  KeyRound,
} from 'lucide-react';
import {
  apiRequest,
  DEPARTMENTS_CATALOG,
  TRADE_META,
  estimateEtaMins,
} from '../api/client';
import SwiggyStepTracker from './SwiggyStepTracker';

function DeptIcon({ tradeRole, className = 'h-4 w-4' }) {
  if (tradeRole === 'PLUMBING') return <Wrench className={className} />;
  if (tradeRole === 'ELECTRICAL') return <Zap className={className} />;
  if (tradeRole === 'APPLIANCE_HVAC') return <Snowflake className={className} />;
  if (tradeRole === 'CLEANING') return <Sparkles className={className} />;
  return <Hammer className={className} />;
}

export default function DepartmentPage({
  slug,
  user,
  services = [],
  tradeRules = [],
  bookings = [],
  onSelectServiceToBook,
  onOpenLocationModal,
  onNavigate,
}) {
  const [nearbyWorkers, setNearbyWorkers] = useState([]);
  const [loadingWorkers, setLoadingWorkers] = useState(false);
  const [tabletDrawerOpen, setTabletDrawerOpen] = useState(false);

  const dept =
    DEPARTMENTS_CATALOG.find((d) => d.slug === slug) || DEPARTMENTS_CATALOG[0];
  const tradeMeta = TRADE_META[dept.tradeRole] || TRADE_META.PLUMBING;
  const isPro = user?.subscriptionPlan === 'preventive_pro';

  const deptServices = useMemo(
    () => services.filter((s) => s.tradeRole === dept.tradeRole),
    [services, dept.tradeRole]
  );

  const deptRule = useMemo(
    () => tradeRules.find((r) => r.tradeRole === dept.tradeRole) || null,
    [tradeRules, dept.tradeRole]
  );

  const latestActiveBooking = useMemo(
    () =>
      bookings.find((b) =>
        ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'].includes(b.status)
      ) || null,
    [bookings]
  );

  useEffect(() => {
    if (!user) return;
    const coords = user.location?.coordinates || [75.824, 26.8549];
    let cancelled = false;
    setLoadingWorkers(true);
    apiRequest(
      `/api/bookings/check-nearby?tradeRole=${encodeURIComponent(dept.tradeRole)}&lat=${coords[1]}&lng=${coords[0]}`
    )
      .then((res) => {
        if (!cancelled) setNearbyWorkers(res.nearbyWorkers || []);
      })
      .catch(() => {
        if (!cancelled) setNearbyWorkers([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingWorkers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dept.tradeRole, user?._id, user?.location?.coordinates?.[0], user?.location?.coordinates?.[1]]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 pb-24 md:pb-10">
      {/* Tablet Collapsible Department Drawer (768px - 1023px) */}
      {tabletDrawerOpen && (
        <div className="fixed inset-0 z-[110] flex bg-black/50 backdrop-blur-sm lg:hidden">
          <div className="w-72 bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EFECE5] pb-3">
              <h3 className="text-sm font-extrabold text-ink">Switch Department</h3>
              <button
                type="button"
                onClick={() => setTabletDrawerOpen(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              {DEPARTMENTS_CATALOG.map((d) => (
                <button
                  key={d.slug}
                  type="button"
                  onClick={() => {
                    setTabletDrawerOpen(false);
                    onNavigate(d.path);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left text-xs font-bold transition ${
                    d.slug === dept.slug
                      ? 'border-pine-600 bg-pine-50 text-pine-800'
                      : 'border-[#E5E2DA] bg-white text-ink hover:bg-slate-50'
                  }`}
                >
                  <DeptIcon tradeRole={d.tradeRole} className="h-4 w-4 shrink-0" />
                  <div>
                    <p>{d.name}</p>
                    <p className="text-[10px] font-normal text-slate-500">{d.shortName}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1" onClick={() => setTabletDrawerOpen(false)} />
        </div>
      )}

      {/* Mobile Swipeable Pills (<768px) + Desktop Quick Department Tabs (1024px+) + Tablet Drawer Trigger */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex w-full gap-2 overflow-x-auto pb-1 snap-x md:hidden lg:flex">
          {DEPARTMENTS_CATALOG.map((d) => {
            const active = d.slug === dept.slug;
            return (
              <button
                key={d.slug}
                type="button"
                onClick={() => onNavigate(d.path)}
                className={`snap-start inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-extrabold transition ${
                  active
                    ? 'bg-ink text-white shadow-sm'
                    : 'border border-[#E5E2DA] bg-white text-slate-700 hover:bg-[#F3F1EB]'
                }`}
              >
                <DeptIcon tradeRole={d.tradeRole} className="h-3.5 w-3.5" />
                {d.shortName}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setTabletDrawerOpen(true)}
          className="hidden items-center gap-2 rounded-full border border-[#DFDCD4] bg-white px-4 py-2 text-xs font-extrabold text-ink shadow-sm md:inline-flex lg:hidden"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-pine-700" />
          Departments ({dept.shortName})
        </button>
      </div>

      {/* Department Hero Header */}
      <section className={`rounded-3xl border border-[#E5E2DA] bg-gradient-to-br ${dept.accent} bg-white p-6 shadow-sm`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${tradeMeta.badgeClass}`}>
              <DeptIcon tradeRole={dept.tradeRole} className="h-3.5 w-3.5" />
              {dept.shortName} Department
            </span>
            <h1 className="mt-2.5 text-2xl font-black text-ink sm:text-3xl">{dept.name}</h1>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">{dept.tagline}</p>
          </div>

          <button
            type="button"
            onClick={onOpenLocationModal}
            className="flex items-center gap-2 rounded-2xl border border-[#DFDCD4] bg-white px-4 py-2.5 text-left text-xs shadow-sm transition hover:border-pine-600"
          >
            <MapPin className="h-4 w-4 shrink-0 text-pine-600" />
            <div>
              <span className="block text-[10px] font-bold uppercase text-slate-400">
                Service Location
              </span>
              <span className="font-extrabold text-ink">
                {user?.addressLabel || 'Confirm Location'}
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* Main Content + Desktop Sticky Summary / Live Tracker Sidebar */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Service Grid + Trade Rules */}
        <div className="space-y-6 lg:col-span-8">
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {deptServices.map((service) => {
              const finalPrice = isPro
                ? service.fixedPrice - Math.round(service.fixedPrice * 0.15)
                : service.fixedPrice;
              const bestWorker = nearbyWorkers[0];
              const eta = bestWorker ? estimateEtaMins(bestWorker.distanceMeters) : null;

              return (
                <div
                  key={service._id}
                  className="flex flex-col justify-between overflow-hidden rounded-3xl border border-[#E5E2DA] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-pine-50 px-2.5 py-0.5 text-[11px] font-bold text-pine-800">
                        <Clock className="h-3 w-3" /> ~{service.estimatedMins}m work
                      </span>
                      {eta !== null && (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                          ETA ~{eta}m
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-extrabold text-ink">{service.title}</h2>
                    <p className="text-xs leading-relaxed text-slate-600">{service.description}</p>

                    <div className="space-y-1 border-t border-[#F0EEE8] pt-3 text-[11px]">
                      <p className="font-bold text-emerald-700">✓ {service.includedTasks[0]}</p>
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
                      <span className="text-[10px] font-bold text-pine-700">
                        {isPro ? 'Preventive Pro 15% OFF' : 'Upfront Fixed Fee'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectServiceToBook(service)}
                      className="rounded-full bg-ink px-4 py-2 text-xs font-extrabold text-white transition hover:bg-pine-700"
                    >
                      Book Now
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {deptRule && (
            <div className="grid gap-4 rounded-3xl border border-[#E5E2DA] bg-white p-5 md:grid-cols-2">
              <div className="rounded-2xl bg-emerald-50/70 p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                  ✅ Scope Included ({dept.shortName})
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-emerald-950">
                  {deptRule.willDo.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl bg-rose-50/70 p-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-rose-900">
                  ❌ Strictly Excluded
                </p>
                <ul className="mt-2 space-y-1.5 text-xs text-rose-950">
                  {deptRule.willNotDo.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs">
            <div>
              <p className="font-extrabold text-ink">Need a custom {dept.shortName} inspection?</p>
              <p className="text-slate-600">Describe the exact issue in your own words &amp; upload optional photos.</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/custom-problem')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 font-extrabold text-white hover:bg-pine-700"
            >
              Custom Problem <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Sticky Summary, Live Distance/ETA Workers & Active Swiggy Tracker */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="space-y-4 lg:sticky lg:top-24">
            {/* Available Specialists Nearby with Real Distance & ETA */}
            <div className="rounded-3xl border border-[#E5E2DA] bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#EFECE5] pb-3">
                <h2 className="text-sm font-extrabold text-ink">
                  Verified Specialists Nearby
                </h2>
                <span className="rounded-full bg-pine-50 px-2.5 py-0.5 text-[11px] font-bold text-pine-700">
                  &le; 15 km
                </span>
              </div>

              {loadingWorkers ? (
                <p className="py-4 text-xs text-slate-500">Calculating distances &amp; ETA...</p>
              ) : nearbyWorkers.length === 0 ? (
                <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  No online KYC-verified {dept.shortName} specialists found within 15 km of{' '}
                  <strong>{user?.addressLabel}</strong>. Try updating your location or checking KYC in Manager Console.
                </div>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {nearbyWorkers.map((w) => (
                    <div
                      key={w._id}
                      className="flex items-center justify-between rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-3 text-xs"
                    >
                      <div>
                        <p className="font-extrabold text-ink">{w.name}</p>
                        <p className="text-[11px] text-slate-500">{w.addressLabel}</p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                          <Star className="h-3 w-3 fill-amber-400 text-amber-500" /> {w.ratingAverage} •{' '}
                          {w.completedJobsCount} jobs
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="block rounded-full bg-emerald-100 px-2.5 py-0.5 font-extrabold text-emerald-800">
                          ~{estimateEtaMins(w.distanceMeters)} mins ETA
                        </span>
                        <span className="mt-1 block text-[11px] font-semibold text-slate-600">
                          {(w.distanceMeters / 1000).toFixed(1)} km away
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Sticky Live Step Tracker Summary */}
            {latestActiveBooking ? (
              <div className="rounded-3xl border border-[#E5E2DA] bg-white p-5 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-pine-700">
                    Your Latest Active Job
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/bookings')}
                    className="text-xs font-bold text-pine-700 underline"
                  >
                    Open Full View
                  </button>
                </div>
                <p className="text-sm font-extrabold text-ink">
                  {latestActiveBooking.isCustom
                    ? latestActiveBooking.customTitle
                    : latestActiveBooking.serviceId?.title}
                </p>
                <SwiggyStepTracker booking={latestActiveBooking} />
                {latestActiveBooking.otpPlainForOwner && (
                  <div className="flex items-center justify-between rounded-2xl bg-pine-50 px-3.5 py-2.5 text-xs border border-pine-200">
                    <span className="inline-flex items-center gap-1.5 font-bold text-pine-900">
                      <KeyRound className="h-3.5 w-3.5" /> Your 4-Digit Start OTP
                    </span>
                    <span className="font-mono text-base font-black tracking-widest text-pine-800">
                      {latestActiveBooking.otpPlainForOwner}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-3xl border border-[#E5E2DA] bg-white p-5 shadow-sm text-xs text-slate-600 space-y-2">
                <p className="flex items-center gap-1.5 font-extrabold text-ink">
                  <ShieldCheck className="h-4 w-4 text-pine-600" /> Quick 3-Step Booking
                </p>
                <p>1. Confirm your live GPS/pin location.</p>
                <p>2. Pick any fixed-price service above.</p>
                <p>3. Track progress live &amp; share your unique 4-digit Start OTP when the technician arrives.</p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
