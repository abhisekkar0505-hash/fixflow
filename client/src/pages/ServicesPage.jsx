import React, { useMemo, useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Star,
  ShieldCheck,
  Clock,
  Check,
  XCircle,
  Wrench,
  Zap,
  Snowflake,
  Sparkles,
  Hammer,
  ArrowRight,
  UserCheck,
  MapPin,
} from 'lucide-react';
import { TRADE_META } from '../api/client';

const TRADE_FILTERS = [
  { key: 'ALL', label: 'All Categories' },
  { key: 'PLUMBING', label: 'Plumbing' },
  { key: 'ELECTRICAL', label: 'Electrical' },
  { key: 'APPLIANCE_HVAC', label: 'AC & Appliances' },
  { key: 'CLEANING', label: 'Deep Cleaning' },
  { key: 'CARPENTRY', label: 'Carpentry' },
];

function TradeIcon({ tradeRole, className = 'h-4 w-4' }) {
  if (tradeRole === 'PLUMBING') return <Wrench className={className} />;
  if (tradeRole === 'ELECTRICAL') return <Zap className={className} />;
  if (tradeRole === 'APPLIANCE_HVAC') return <Snowflake className={className} />;
  if (tradeRole === 'CLEANING') return <Sparkles className={className} />;
  return <Hammer className={className} />;
}

export default function ServicesPage({
  user,
  services = [],
  workers = [],
  userLocation = null,
}) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTrade = searchParams.get('trade') || 'ALL';
  const [selectedTrade, setSelectedTrade] = useState(initialTrade);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    const paramTrade = searchParams.get('trade') || 'ALL';
    setSelectedTrade(paramTrade);
  }, [searchParams]);

  const isPro = user?.subscriptionPlan === 'preventive_pro';

  function handleSelectTrade(tradeKey) {
    setSelectedTrade(tradeKey);
    if (tradeKey === 'ALL') {
      setSearchParams({});
    } else {
      setSearchParams({ trade: tradeKey });
    }
  }

  const filteredWorkers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return workers.filter((w) => {
      const matchesTrade = selectedTrade === 'ALL' || w.tradeRole === selectedTrade;
      if (!matchesTrade) return false;
      if (!q) return true;
      const tradeLabel = TRADE_META[w.tradeRole]?.label || w.tradeRole;
      return (
        String(w.name || '').toLowerCase().includes(q) ||
        String(tradeLabel).toLowerCase().includes(q) ||
        String(w.addressLabel || '').toLowerCase().includes(q)
      );
    });
  }, [workers, selectedTrade, searchTerm]);

  const filteredServices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return services.filter((s) => {
      const matchesTrade = selectedTrade === 'ALL' || s.tradeRole === selectedTrade;
      if (!matchesTrade) return false;
      if (!q) return true;
      const tradeLabel = TRADE_META[s.tradeRole]?.label || s.tradeRole;
      return (
        String(s.title || '').toLowerCase().includes(q) ||
        String(s.description || '').toLowerCase().includes(q) ||
        String(tradeLabel).toLowerCase().includes(q)
      );
    });
  }, [services, selectedTrade, searchTerm]);

  function getWorkerForTrade(tradeRole) {
    return (
      workers.find((w) => w.tradeRole === tradeRole && w.isVerified && w.isOnline) ||
      workers.find((w) => w.tradeRole === tradeRole && w.isVerified) ||
      workers.find((w) => w.tradeRole === tradeRole) ||
      null
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-6">
      {/* Header & Search Bar */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-3 py-1 text-xs font-extrabold text-pine-700">
              <ShieldCheck className="h-3.5 w-3.5" /> Fixed Upfront Pricing &amp; Verified Workers
            </span>
            <h1 className="mt-2.5 text-3xl font-black tracking-tight text-ink">
              Services &amp; Verified Specialists
            </h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Browse fixed-price repairs or choose a KYC-verified specialist directly.
              {userLocation?.englishAddress
                ? ` Booking for: ${userLocation.englishAddress}`
                : ' You will only be asked for your service address when booking.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/custom-problem')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DFDCD4] bg-[#FAF9F6] px-4 py-2 text-xs font-extrabold text-ink transition hover:border-pine-600 hover:bg-pine-50"
          >
            <span>Need a Custom Issue Inspection?</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Category Filter Tabs & Search */}
        <div className="mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-2">
            {TRADE_FILTERS.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => handleSelectTrade(t.key)}
                className={`rounded-full px-4 py-2 text-xs font-extrabold transition ${
                  selectedTrade === t.key
                    ? 'bg-ink text-white shadow-sm'
                    : 'border border-[#DFDCD4] bg-[#FAF9F6] text-slate-700 hover:border-pine-600 hover:text-pine-700'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search service, trade, or worker..."
              className="w-full rounded-full border border-[#DFDCD4] bg-[#FAF9F6] py-2 pl-10 pr-4 text-xs font-semibold text-ink focus:border-pine-600 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Verified Specialists Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-black text-ink">
              Verified Specialists ({filteredWorkers.length})
            </h2>
            <p className="text-xs text-slate-500">
              Select a technician to book directly on our dedicated booking page
            </p>
          </div>
        </div>

        {filteredWorkers.length === 0 ? (
          <div className="rounded-3xl border border-[#E5E2DA] bg-white p-8 text-center text-sm text-slate-500">
            No specialists matched your current filter.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredWorkers.map((worker) => {
              const meta = TRADE_META[worker.tradeRole] || TRADE_META.PLUMBING;
              const defaultSvc = services.find((s) => s.tradeRole === worker.tradeRole);
              return (
                <div
                  key={worker._id}
                  className="flex flex-col justify-between rounded-3xl border border-[#E5E2DA] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                      >
                        <TradeIcon tradeRole={worker.tradeRole} className="h-3 w-3" />
                        {meta.label}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                          worker.isVerified
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        <UserCheck className="h-3 w-3" />
                        {worker.isVerified ? 'KYC Verified' : 'Pending KYC'}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-lg font-extrabold text-ink">{worker.name}</h3>
                      <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                        <MapPin className="h-3.5 w-3.5 text-pine-600" />
                        <span>{worker.addressLabel || 'Service Area Verified'}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-bold text-slate-700">
                      <span className="inline-flex items-center gap-1 text-amber-600">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        {Number(worker.ratingAverage || 4.8).toFixed(1)}
                      </span>
                      <span>• {worker.completedJobsCount || 0} completed jobs</span>
                      <span
                        className={`ml-auto rounded-full px-2 py-0.5 text-[10px] ${
                          worker.isOnline
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {worker.isOnline ? 'Online' : 'Offline'}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#EFECE5] pt-4">
                    <div className="text-xs">
                      <span className="block text-[10px] font-semibold uppercase text-slate-400">
                        Starting From
                      </span>
                      <span className="text-base font-black text-ink">
                        ₹{defaultSvc ? defaultSvc.fixedPrice : 199}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/book/${worker._id}${defaultSvc ? `?serviceId=${encodeURIComponent(defaultSvc._id)}` : ''}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full bg-pine-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700"
                    >
                      <span>Book Worker</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Fixed-Price Services Catalog */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-black text-ink">
            Fixed-Price Scope-Locked Services ({filteredServices.length})
          </h2>
          <p className="text-xs text-slate-500">
            Transparent pricing, clear Included vs. Excluded task boundaries, and escrow protection
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filteredServices.map((service) => {
            const meta = TRADE_META[service.tradeRole] || TRADE_META.PLUMBING;
            const finalPrice = isPro
              ? service.fixedPrice - Math.round(service.fixedPrice * 0.15)
              : service.fixedPrice;
            const matchedWorker = getWorkerForTrade(service.tradeRole);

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
                        <Clock className="h-3 w-3 text-pine-600" /> ~{service.estimatedMins} mins
                      </span>
                    </div>
                    <h3 className="mt-3 text-lg font-extrabold text-ink">{service.title}</h3>
                    <p className="mt-1 text-xs text-slate-600">{service.description}</p>
                  </div>

                  <div className="space-y-2.5 p-5 text-xs">
                    <div>
                      <p className="text-[11px] font-extrabold uppercase text-emerald-800">Included</p>
                      <ul className="mt-1 space-y-1 text-slate-700">
                        {service.includedTasks?.slice(0, 2).map((task) => (
                          <li key={task} className="flex items-start gap-1.5">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>{task}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-[11px] font-extrabold uppercase text-rose-700">Excluded</p>
                      <ul className="mt-1 space-y-1 text-slate-600">
                        {service.excludedTasks?.slice(0, 1).map((task) => (
                          <li key={task} className="flex items-start gap-1.5">
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                            <span>{task}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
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
                    <p className="text-[10px] font-semibold text-pine-700">
                      {matchedWorker ? `Specialist: ${matchedWorker.name}` : 'Verified Specialist'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/book/${matchedWorker ? matchedWorker._id : 'any'}?serviceId=${encodeURIComponent(
                          service._id
                        )}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-pine-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700"
                  >
                    <span>Book Worker</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
