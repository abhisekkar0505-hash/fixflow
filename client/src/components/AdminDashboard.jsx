import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Wallet,
  CheckCircle2,
  UserCheck,
  UserX,
  ClipboardList,
} from 'lucide-react';
import { apiRequest, TRADE_META, STATUS_META } from '../api/client';

export default function AdminDashboard({ overview, onRefreshOverview, notify }) {
  const [busyId, setBusyId] = useState('');

  if (!overview) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 text-center text-sm text-slate-500">
        Loading FixFlow Manager Control Center...
      </div>
    );
  }

  const { stats, technicians = [], disputes = [], bookings = [] } = overview;

  async function handleVerifyTech(techId, isVerified) {
    setBusyId(techId);
    try {
      await apiRequest(`/api/admin/technicians/${techId}/verify`, {
        method: 'PATCH',
        body: { isVerified },
      });
      await onRefreshOverview();
      notify(
        isVerified
          ? 'Worker KYC Approved! They can now receive and accept live jobs.'
          : 'Worker verification revoked.'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleResolveDispute(bookingId) {
    setBusyId(bookingId);
    try {
      await apiRequest(`/api/admin/bookings/${bookingId}/resolve-dispute`, {
        method: 'PATCH',
        body: {
          note: 'Manager audited Before & After photos. Booked scope completed; payout released to worker.',
        },
      });
      await onRefreshOverview();
      notify('Dispute resolved! Escrow payout released to worker and unfair rating shield kept.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      {/* Manager Header + KPI Strip */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-pine-50 px-3 py-1 text-xs font-bold text-pine-700">
              <ShieldCheck className="h-3.5 w-3.5" /> FixFlow Operations & Trust Center
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-ink">Manager Control Center</h1>
            <p className="text-xs text-slate-600">
              Approve newly registered technicians (KYC gate), audit Before/After dispute photos, and monitor Jaipur escrow volume.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4">
            <p className="text-xs font-semibold text-slate-500">Released Payouts</p>
            <p className="mt-1 text-2xl font-black text-pine-700">₹{stats.releasedPayoutAmount}</p>
          </div>
          <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4">
            <p className="text-xs font-semibold text-slate-500">Held in Escrow</p>
            <p className="mt-1 text-2xl font-black text-ink">₹{stats.heldEscrowAmount}</p>
          </div>
          <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4">
            <p className="text-xs font-semibold text-slate-500">Completed Jobs</p>
            <p className="mt-1 text-2xl font-black text-ink">{stats.completedJobs}</p>
          </div>
          <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4">
            <p className="text-xs font-semibold text-slate-500">Pending Worker KYC</p>
            <p className="mt-1 text-2xl font-black text-amber-600">{stats.pendingKycCount}</p>
          </div>
          <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-4">
            <p className="text-xs font-semibold text-slate-500">Open Disputes</p>
            <p className="mt-1 text-2xl font-black text-rose-600">{stats.disputeCount}</p>
          </div>
        </div>
      </section>

      {/* DISPUTE & QUARANTINED RATING RESOLVER */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#EFECE5] pb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-rose-600" />
            <h2 className="text-lg font-extrabold text-ink">
              Secret Code Dispute & Photo Audit Queue ({disputes.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Compare Before & After photos side-by-side before releasing worker payout
          </span>
        </div>

        {disputes.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">
            No active disputes. If a worker reports a Secret Code refusal, it will appear here immediately.
          </p>
        ) : (
          <div className="mt-4 space-y-5">
            {disputes.map((b) => (
              <div
                key={b._id}
                className="rounded-2xl border-2 border-rose-200 bg-rose-50/40 p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-rose-600 px-3 py-0.5 text-[11px] font-bold text-white">
                        {b.status === 'OTP_DISPUTE_HOLD' ? 'ACTION NEEDED: PAYOUT FROZEN' : 'RESOLVED DISPUTE'}
                      </span>
                      {b.ratingQuarantined && (
                        <span className="rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-bold text-amber-900">
                          Revenge Rating ({b.rating}★) Quarantined
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-base font-extrabold text-ink">{b.serviceId?.title}</h3>
                    <p className="text-xs text-slate-600">
                      Customer: <strong>{b.homeownerId?.name}</strong> • Worker:{' '}
                      <strong>{b.technicianId?.name}</strong> • Escrow Amount:{' '}
                      <strong className="text-ink">₹{b.totalAmount}</strong>
                    </p>
                    <p className="mt-1 text-xs font-medium text-rose-800">
                      Dispute Note: {b.disputeReason}
                    </p>
                  </div>

                  {b.status === 'OTP_DISPUTE_HOLD' ? (
                    <button
                      onClick={() => handleResolveDispute(b._id)}
                      disabled={busyId === b._id}
                      className="inline-flex items-center gap-1.5 rounded-2xl bg-pine-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-pine-700"
                    >
                      <Wallet className="h-4 w-4" />
                      <span>
                        {busyId === b._id
                          ? 'Releasing...'
                          : `Release Payout to Worker (₹${b.totalAmount})`}
                      </span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="h-4 w-4" /> Payout Released
                    </span>
                  )}
                </div>

                {/* Side-by-Side Photo Proof Comparison */}
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <div className="overflow-hidden rounded-2xl border border-[#DFDCD4] bg-white">
                    <div className="border-b border-[#EFECE5] bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-slate-700">
                      Before Repair Photo
                    </div>
                    {b.beforePhotoUrl ? (
                      <img
                        src={b.beforePhotoUrl}
                        alt="Before"
                        className="h-52 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-40 items-center justify-center text-xs text-slate-400">
                        No Before Photo uploaded
                      </div>
                    )}
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-[#DFDCD4] bg-white">
                    <div className="border-b border-[#EFECE5] bg-[#FAF9F6] px-3 py-1.5 text-xs font-bold text-pine-700">
                      After Repair Photo
                    </div>
                    {b.afterPhotoUrl ? (
                      <img
                        src={b.afterPhotoUrl}
                        alt="After"
                        className="h-52 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-40 items-center justify-center text-xs text-slate-400">
                        No After Photo uploaded
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* TECHNICIAN KYC APPROVAL QUEUE */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#EFECE5] pb-3">
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-pine-600" />
            <h2 className="text-lg font-extrabold text-ink">
              Technician KYC Verification Queue ({technicians.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            Unverified workers cannot accept jobs until approved here
          </span>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {technicians.map((tech) => {
            const trade = TRADE_META[tech.tradeRole] || { label: tech.tradeRole };
            return (
              <div
                key={tech._id}
                className={`flex items-center justify-between gap-4 rounded-2xl border p-4 ${
                  tech.isVerified
                    ? 'border-[#E6E3DC] bg-[#FAF9F6]'
                    : 'border-2 border-amber-300 bg-amber-50/70'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-ink">{tech.name}</span>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700 border border-[#E2DFD7]">
                      {trade.label}
                    </span>
                    {!tech.isVerified && (
                      <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-[10px] font-black text-amber-950">
                        KYC PENDING
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {tech.email} • {tech.phone}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Docs: {tech.kycDocumentNote || 'Standard Jaipur Trade ID'}
                  </p>
                </div>

                {tech.isVerified ? (
                  <button
                    onClick={() => handleVerifyTech(tech._id, false)}
                    disabled={busyId === tech._id}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <UserX className="h-3.5 w-3.5" /> Revoke
                  </button>
                ) : (
                  <button
                    onClick={() => handleVerifyTech(tech._id, true)}
                    disabled={busyId === tech._id}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-pine-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-pine-700"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> Approve KYC
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* LIVE ALL BOOKINGS MONITOR */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2 border-b border-[#EFECE5] pb-3">
          <ClipboardList className="h-5 w-5 text-pine-600" />
          <h2 className="text-lg font-extrabold text-ink">All Jaipur Bookings ({bookings.length})</h2>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#EFECE5] text-[11px] font-bold uppercase text-slate-500">
                <th className="pb-2.5 pr-4">Service</th>
                <th className="pb-2.5 pr-4">Customer</th>
                <th className="pb-2.5 pr-4">Worker</th>
                <th className="pb-2.5 pr-4">Status</th>
                <th className="pb-2.5 pr-4">Payment</th>
                <th className="pb-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F1EB]">
              {bookings.map((b) => {
                const statusInfo = STATUS_META[b.status] || {
                  label: b.status,
                  color: 'bg-slate-100 text-slate-800',
                };
                return (
                  <tr key={b._id}>
                    <td className="py-3 pr-4 font-bold text-ink">{b.serviceId?.title}</td>
                    <td className="py-3 pr-4 text-slate-600">{b.homeownerId?.name}</td>
                    <td className="py-3 pr-4 text-slate-600">
                      {b.technicianId?.name || <span className="italic text-slate-400">Unassigned</span>}
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusInfo.color}`}>
                        {statusInfo.label}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-semibold text-slate-600">
                      {b.paymentStatus.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 text-right font-extrabold text-ink">₹{b.totalAmount}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
