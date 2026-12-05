import React, { useState, useMemo, useEffect } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Sparkles,
  Clock,
  MapPin,
  KeyRound,
  Star,
  AlertTriangle,
  History,
  Wrench,
  Zap,
  Snowflake,
  Hammer,
  Camera,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { apiRequest, API_BASE, TRADE_META, STATUS_META, emitCrossTabSync } from '../api/client';
import LiveMap from './LiveMap';
import JobChat from './JobChat';
import LocationSelectorBar from './LocationSelectorBar';
import SwiggyStepTracker from './SwiggyStepTracker';

function TradeIcon({ tradeRole, className = 'h-5 w-5' }) {
  if (tradeRole === 'PLUMBING') return <Wrench className={className} />;
  if (tradeRole === 'ELECTRICAL') return <Zap className={className} />;
  if (tradeRole === 'APPLIANCE_HVAC') return <Snowflake className={className} />;
  if (tradeRole === 'CLEANING') return <Sparkles className={className} />;
  return <Hammer className={className} />;
}

export default function HomeownerPortal({
  user,
  services,
  tradeRules,
  bookings,
  initialTrade = 'ALL',
  onSelectServiceToBook,
  onBookAgain,
  onSwitchToHomeowner,
  onUserUpdated,
  onBookingsRefresh,
  notify,
  navigate,
}) {
  const [selectedTrade, setSelectedTrade] = useState(initialTrade);
  const [togglingPlan, setTogglingPlan] = useState(false);
  const [respondingAddonId, setRespondingAddonId] = useState('');
  const [ratingTarget, setRatingTarget] = useState(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  useEffect(() => {
    if (initialTrade) setSelectedTrade(initialTrade);
  }, [initialTrade]);

  const isHomeowner = user?.role === 'homeowner';
  const isPro = user?.subscriptionPlan === 'preventive_pro';

  const filteredServices = useMemo(() => {
    if (selectedTrade === 'ALL') return services;
    return services.filter((s) => s.tradeRole === selectedTrade);
  }, [services, selectedTrade]);

  const activeBookings = useMemo(
    () =>
      bookings.filter((b) =>
        ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING', 'OTP_DISPUTE_HOLD'].includes(
          b.status
        )
      ),
    [bookings]
  );

  const pastBookings = useMemo(
    () => bookings.filter((b) => ['COMPLETED', 'CANCELLED'].includes(b.status)),
    [bookings]
  );

  const selectedRule = useMemo(
    () => tradeRules.find((r) => r.tradeRole === selectedTrade) || null,
    [tradeRules, selectedTrade]
  );

  async function handleTogglePreventivePro() {
    if (!isHomeowner) {
      onSwitchToHomeowner?.();
      return;
    }
    setTogglingPlan(true);
    try {
      const nextPlan = isPro ? 'none' : 'preventive_pro';
      const res = await apiRequest('/api/auth/subscription', {
        method: 'PATCH',
        body: { subscriptionPlan: nextPlan },
      });
      onUserUpdated(res.user);
      notify(
        nextPlan === 'preventive_pro'
          ? 'Monthly Home Care Plan activated! 15% OFF applied to all services.'
          : 'Switched to standard on-demand pricing.'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setTogglingPlan(false);
    }
  }

  async function handleAddonRespond(bookingId, approve) {
    setRespondingAddonId(bookingId);
    try {
      await apiRequest(`/api/bookings/${bookingId}/addon-respond`, {
        method: 'PATCH',
        body: { approve },
      });
      await onBookingsRefresh();
      emitCrossTabSync('BOOKING_SYNC', { bookingId });
      notify(approve ? 'Spare part approved & added to escrow.' : 'Spare part request declined.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setRespondingAddonId('');
    }
  }

  async function handleCancelBooking(bookingId) {
    setRespondingAddonId(bookingId);
    try {
      await apiRequest(`/api/bookings/${bookingId}/cancel`, { method: 'PATCH' });
      await onBookingsRefresh();
      emitCrossTabSync('BOOKING_SYNC', { bookingId });
      notify('Booking cancelled, escrow refunded, and live GPS/OTP deactivated.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setRespondingAddonId('');
    }
  }

  async function handleToggleLocationSharing(booking, nextActive) {
    setRespondingAddonId(booking._id);
    if (!nextActive) {
      try {
        await apiRequest(`/api/bookings/${booking._id}/location-sharing`, {
          method: 'PATCH',
          body: { active: false },
        });
        await onBookingsRefresh();
        emitCrossTabSync('BOOKING_SYNC', { bookingId: booking._id });
        notify('Live location sharing stopped. Your live GPS is no longer shared with the worker.');
      } catch (err) {
        notify(err.message, 'error');
      } finally {
        setRespondingAddonId('');
      }
      return;
    }

    if (!navigator?.geolocation) {
      setRespondingAddonId('');
      notify('Browser geolocation is unavailable on this device.', 'error');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await apiRequest(`/api/bookings/${booking._id}/location-sharing`, {
            method: 'PATCH',
            body: {
              active: true,
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6)),
            },
          });
          await onBookingsRefresh();
          emitCrossTabSync('BOOKING_SYNC', { bookingId: booking._id });
          notify('Explicit consent recorded — live location sharing is now ACTIVE for your assigned worker.');
        } catch (err) {
          notify(err.message, 'error');
        } finally {
          setRespondingAddonId('');
        }
      },
      (err) => {
        setRespondingAddonId('');
        notify(
          err.code === 1
            ? 'Browser location permission was denied. Enable GPS permission in browser settings before sharing live location.'
            : `GPS unavailable (${err.message}).`,
          'warning'
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
  }

  async function handleSubmitRating(e) {
    e.preventDefault();
    if (!ratingTarget) return;
    setSubmittingRating(true);
    try {
      const res = await apiRequest(`/api/bookings/${ratingTarget._id}/rate`, {
        method: 'POST',
        body: { rating: ratingStars, comment: ratingComment },
      });
      setRatingTarget(null);
      setRatingComment('');
      setRatingStars(5);
      await onBookingsRefresh();
      if (res.quarantined) {
        notify(
          'Rating recorded. Because this job had an active scope dispute, low ratings are quarantined from hurting the worker’s score.',
          'warning'
        );
      } else {
        notify('Thank you for rating your FixFlow repair!');
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSubmittingRating(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-6">
      {!isHomeowner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <span>
            You are viewing the Booking Catalog while signed in as <strong>{user.name}</strong> ({user.role}). Switch to a Customer account to place or track live bookings.
          </span>
          <button
            onClick={onSwitchToHomeowner}
            className="rounded-full bg-ink px-4 py-1.5 font-extrabold text-white hover:bg-pine-700"
          >
            Switch to Homeowner (Pro)
          </button>
        </div>
      )}

      {/* Live Service Location Selector */}
      {isHomeowner && (
        <LocationSelectorBar
          user={user}
          onUserUpdated={onUserUpdated}
          notify={notify}
          title="Your Live Customer Location (Used to Match Nearby Workers Within 15 km)"
        />
      )}

      {/* Booking Page Header + Monthly Home Care Plan Switch */}
      <section className="relative overflow-hidden rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm md:p-8">
        <div className="grid items-center gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full bg-pine-50 px-3.5 py-1 text-xs font-bold text-pine-700">
              <ShieldCheck className="h-4 w-4" />
              <span>Book Fixed-Price Repairs & Track Live Worker GPS</span>
            </div>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink md:text-4xl">
              {isHomeowner
                ? `Hello, ${user.name.split(' ')[0]} — Book or Track Your Home Repairs`
                : 'FixFlow Service Catalog & Booking'}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
              Every service shows its exact ₹ price, Included vs. Strictly Excluded tasks, and capped spare parts upfront before your payment is held in escrow.
            </p>
          </div>

          <div className="rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                  <Sparkles className="h-3 w-3" /> Monthly Home Care Plan
                </span>
                <h2 className="mt-2 text-base font-extrabold text-ink">
                  Preventive Pro {isPro ? '(Active — 15% OFF)' : '(Save 15%)'}
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Instant 15% discount on every repair + permanent Home Care Repair History log.
                </p>
              </div>
              <button
                type="button"
                onClick={handleTogglePreventivePro}
                disabled={togglingPlan}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-1 transition ${
                  isPro ? 'bg-pine-600' : 'bg-slate-300'
                }`}
                aria-label="Toggle Monthly Home Care Plan"
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    isPro ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-[#E6E3DC] pt-2.5 text-xs text-slate-600">
              <span>Home Address: <strong className="text-ink">{user.addressLabel}</strong></span>
              <span className="font-semibold text-pine-700">{pastBookings.length} logged repairs</span>
            </div>
          </div>
        </div>
      </section>

      {/* ACTIVE REPAIRS SECTION */}
      {isHomeowner && activeBookings.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-extrabold text-ink">Live Active Repairs ({activeBookings.length})</h2>
            <span className="text-xs font-semibold text-pine-700">Updates automatically in real time</span>
          </div>

          <div className="space-y-5">
            {activeBookings.map((booking) => {
              const statusInfo = STATUS_META[booking.status] || {
                label: booking.status,
                color: 'bg-slate-100 text-slate-800',
              };
              const techCoords = booking.technicianId?.location?.coordinates || null;

              return (
                <div
                  key={booking._id}
                  className="overflow-hidden rounded-3xl border border-[#DFDCD4] bg-white p-5 shadow-sm md:p-6"
                >
                  {booking.status === 'ADDON_PENDING' && booking.pendingAddOn && (
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-orange-300 bg-orange-50 p-4">
                      <div>
                        <span className="inline-block rounded-full bg-orange-200 px-2.5 py-0.5 text-[11px] font-extrabold text-orange-900">
                          SPARE PART APPROVAL REQUESTED
                        </span>
                        <h3 className="mt-1 text-base font-extrabold text-ink">
                          Worker requested approved part: {booking.pendingAddOn.name} (₹{booking.pendingAddOn.price})
                        </h3>
                        <p className="text-xs text-slate-700">
                          Capped FixFlow rate card price — no cash needed at the doorstep. Approve to add to safe escrow?
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleAddonRespond(booking._id, false)}
                          disabled={respondingAddonId === booking._id}
                          className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          Reject
                        </button>
                        <button
                          onClick={() => handleAddonRespond(booking._id, true)}
                          disabled={respondingAddonId === booking._id}
                          className="rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-pine-700"
                        >
                          Approve (+₹{booking.pendingAddOn.price})
                        </button>
                      </div>
                    </div>
                  )}

                  {booking.status === 'OTP_DISPUTE_HOLD' && (
                    <div className="mb-5 rounded-2xl border border-rose-300 bg-rose-50 p-4">
                      <div className="flex items-center gap-2 text-sm font-extrabold text-rose-900">
                        <AlertTriangle className="h-4 w-4" />
                        <span>Payment Frozen — Manager Reviewing Before & After Photos</span>
                      </div>
                      <p className="mt-1 text-xs text-rose-800">
                        Reason reported: {booking.disputeReason}
                      </p>
                    </div>
                  )}

                  <div className="grid gap-6 lg:grid-cols-12">
                    <div className="space-y-4 lg:col-span-6">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <span
                            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-bold ${statusInfo.color}`}
                          >
                            {statusInfo.label}
                          </span>
                          {booking.isCustom && (
                            <span className="ml-2 inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                              Custom Problem
                            </span>
                          )}
                          <h3 className="mt-2 text-lg font-extrabold text-ink">
                            {booking.isCustom
                              ? booking.customTitle
                              : booking.serviceId?.title || 'Home Repair'}
                          </h3>
                          <p className="flex items-center gap-1 text-xs text-slate-500">
                            <MapPin className="h-3.5 w-3.5" /> {booking.serviceLocation?.address}
                          </p>
                          {(booking.isCustom || booking.requestedExtraWork?.length > 0 || booking.extraWorkNote) && (
                            <div className="mt-2 space-y-1 rounded-xl border border-[#EAE7DF] bg-[#FAF9F6] p-2.5 text-xs text-slate-700">
                              {booking.isCustom && booking.customDescription && (
                                <p>{booking.customDescription}</p>
                              )}
                              {booking.requestedExtraWork?.length > 0 && (
                                <p className="font-semibold text-pine-800">
                                  Additional Work: {booking.requestedExtraWork.map((e) => `${e.name} (+₹${e.price})`).join(', ')}
                                </p>
                              )}
                              {booking.extraWorkNote && (
                                <p>Extra Note: {booking.extraWorkNote}</p>
                              )}
                              {booking.customPhotoUrls?.length > 0 && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                  {booking.customPhotoUrls.map((url) => (
                                    <img
                                      key={url}
                                      src={`${API_BASE}${url}`}
                                      alt="Custom issue"
                                      className="h-14 w-16 rounded-lg border border-[#DFDCD4] object-cover"
                                    />
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] px-4 py-2.5 text-right">
                          <p className="text-[11px] font-semibold text-slate-500">Escrow Total</p>
                          <p className="text-xl font-extrabold text-pine-700">₹{booking.totalAmount}</p>
                          <p className="text-[10px] font-bold uppercase text-pine-600">
                            {booking.paymentStatus.replace(/_/g, ' ')}
                          </p>
                        </div>
                      </div>

                      <SwiggyStepTracker booking={booking} />

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-pine-500/40 bg-pine-50 p-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-pine-600 text-white">
                            <KeyRound className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="text-xs font-extrabold uppercase tracking-wider text-pine-700">
                              Your Unique 4-Digit Start OTP
                            </p>
                            <p className="text-xs text-slate-600">
                              {booking.otpPlainForOwner
                                ? 'Share this Start PIN verbally when the technician arrives to begin work.'
                                : 'Start OTP verified — work is currently in progress.'}
                            </p>
                          </div>
                        </div>
                        <div className="rounded-2xl bg-white px-5 py-2 font-mono text-3xl font-black tracking-[0.28em] text-ink shadow-sm ring-1 ring-pine-500/20">
                          {booking.otpPlainForOwner || 'VERIFIED'}
                        </div>
                      </div>

                      {/* Explicit Live Location Sharing Control Box */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-3.5 text-xs">
                        <div>
                          <p className="font-extrabold text-ink">
                            {booking.status === 'REQUESTED'
                              ? 'Live Location: Protected Until Assignment'
                              : booking.locationSharingActive && booking.liveLocationConsent
                              ? 'Live Location Sharing: ACTIVE'
                              : 'Live Location Sharing: OFF (Private)'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {booking.status === 'REQUESTED'
                              ? booking.liveLocationConsent
                                ? 'You opted in — sharing begins only after a worker accepts.'
                                : 'Off by default. You can enable sharing once a worker is assigned.'
                              : booking.locationSharingActive && booking.liveLocationConsent
                              ? 'Streaming real-time GPS only to your assigned worker.'
                              : 'Your live GPS is NOT being shared with anyone.'}
                          </p>
                        </div>
                        {['ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'].includes(booking.status) && (
                          booking.locationSharingActive && booking.liveLocationConsent ? (
                            <button
                              type="button"
                              disabled={respondingAddonId === booking._id}
                              onClick={() => handleToggleLocationSharing(booking, false)}
                              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-extrabold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
                            >
                              Stop Sharing Location
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={respondingAddonId === booking._id}
                              onClick={() => handleToggleLocationSharing(booking, true)}
                              className="rounded-xl bg-pine-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-pine-700 disabled:opacity-60"
                            >
                              Allow &amp; Share Live Location
                            </button>
                          )
                        )}
                      </div>

                      {booking.technicianId ? (
                        <div className="flex items-center justify-between rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] p-3.5">
                          <div>
                            <p className="text-xs font-semibold text-slate-500">Assigned Verified Worker</p>
                            <p className="text-sm font-extrabold text-ink">{booking.technicianId.name}</p>
                            <p className="text-xs text-slate-600">
                              {booking.technicianId.phone} • ★ {booking.technicianId.ratingAverage} ({booking.technicianId.completedJobsCount} jobs)
                            </p>
                          </div>
                          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                            KYC Verified
                          </span>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-900">
                          {booking.preferredTechnicianId
                            ? `Sent directly to your chosen nearby worker: ${booking.preferredTechnicianId.name} (waiting for acceptance)...`
                            : `Broadcasting Geo-Radar alert to verified ${TRADE_META[booking.tradeRole]?.label}s near your home...`}
                        </div>
                      )}

                      {booking.approvedAddOns?.length > 0 && (
                        <div className="rounded-2xl border border-[#ECE9E1] bg-white p-3.5">
                          <p className="text-xs font-bold text-slate-700">Approved Spare Parts</p>
                          <ul className="mt-1.5 space-y-1 text-xs">
                            {booking.approvedAddOns.map((a, idx) => (
                              <li key={idx} className="flex justify-between text-slate-600">
                                <span>{a.name}</span>
                                <span className="font-bold text-ink">₹{a.price}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {(booking.beforePhotoUrl || booking.afterPhotoUrl) && (
                        <div className="grid grid-cols-2 gap-3">
                          {booking.beforePhotoUrl && (
                            <div className="overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
                              <img
                                src={booking.beforePhotoUrl}
                                alt="Before repair"
                                className="h-32 w-full object-cover"
                              />
                              <p className="px-2.5 py-1.5 text-[11px] font-bold text-slate-700">
                                Before Photo Proof
                              </p>
                            </div>
                          )}
                          {booking.afterPhotoUrl && (
                            <div className="overflow-hidden rounded-2xl border border-[#E6E3DC] bg-white">
                              <img
                                src={booking.afterPhotoUrl}
                                alt="After repair"
                                className="h-32 w-full object-cover"
                              />
                              <p className="px-2.5 py-1.5 text-[11px] font-bold text-pine-700">
                                After Photo Proof
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      {booking.status === 'OTP_DISPUTE_HOLD' && booking.rating === null && (
                        <button
                          onClick={() => setRatingTarget(booking)}
                          className="w-full rounded-xl border border-[#DFDCD4] bg-[#FAF9F6] py-2 text-xs font-bold text-ink hover:bg-slate-100"
                        >
                          Leave Feedback / Rating
                        </button>
                      )}

                      {['REQUESTED', 'ASSIGNED'].includes(booking.status) && (
                        <button
                          type="button"
                          onClick={() => handleCancelBooking(booking._id)}
                          disabled={respondingAddonId === booking._id}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {respondingAddonId === booking._id ? 'Cancelling...' : 'Cancel Booking & Stop Live GPS'}
                        </button>
                      )}
                    </div>

                    <div className="space-y-4 lg:col-span-6">
                      <LiveMap
                        homeCoords={booking.userLiveLocation?.coordinates || null}
                        techCoords={techCoords}
                        homeLabel={booking.serviceLocation?.address}
                        techLabel={booking.technicianId?.name || 'Worker'}
                        locationSharingActive={Boolean(
                          booking.locationSharingActive &&
                            booking.liveLocationConsent &&
                            booking.userLiveLocation?.coordinates?.length === 2
                        )}
                        userLiveUpdatedAt={booking.userLiveLocation?.updatedAt}
                        heightClass="h-60"
                      />
                      <JobChat booking={booking} currentUser={user} onBookingUpdated={onBookingsRefresh} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* CUSTOM PROBLEM CTA BANNER */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-200/80 text-amber-900">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-ink">
              Don&apos;t see your exact issue listed below?
            </h2>
            <p className="text-xs text-slate-600">
              Submit a Custom Problem with your own description, category, and optional photos — nearby specialists will assess and quote transparently.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate?.('/custom-problem')}
          className="rounded-xl bg-ink px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700"
        >
          Describe Custom Problem
        </button>
      </section>

      {/* TRADE FILTER PILLS + ALL 8 SERVICES */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-ink">All Standardized Fixed-Price Services ({services.length})</h2>
            <p className="text-xs text-slate-500">
              Select one of the 5 verified departments — each technician strictly performs their own trade only.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'ALL', label: 'All Departments' },
              { id: 'PLUMBING', label: '🔧 Plumbing' },
              { id: 'ELECTRICAL', label: '⚡ Electrical' },
              { id: 'APPLIANCE_HVAC', label: '❄️ Appliances' },
              { id: 'CLEANING', label: '✨ Deep Cleaning' },
              { id: 'CARPENTRY', label: '🪚 Carpentry' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSelectedTrade(tab.id)}
                className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                  selectedTrade === tab.id
                    ? 'bg-ink text-white shadow-sm'
                    : 'border border-[#E2DFD7] bg-white text-slate-700 hover:bg-[#F2F0EA]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {selectedRule && (
          <div className="grid gap-4 rounded-3xl border border-[#E5E2DA] bg-white p-5 md:grid-cols-2">
            <div className="rounded-2xl bg-emerald-50/70 p-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                ✅ What our {selectedRule.label} WILL Do
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-emerald-950">
                {selectedRule.willDo.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl bg-rose-50/70 p-4">
              <p className="text-xs font-extrabold uppercase tracking-wider text-rose-800">
                ❌ Strictly Excluded (Will NOT Do)
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-rose-950">
                {selectedRule.willNotDo.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          {filteredServices.map((service) => {
            const meta = TRADE_META[service.tradeRole];
            const discountedPrice = isPro
              ? service.fixedPrice - Math.round(service.fixedPrice * 0.15)
              : service.fixedPrice;

            return (
              <div
                key={service._id}
                className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-[#E5E2DA] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <div>
                  <div className={`relative bg-gradient-to-br ${meta.accentBg} p-5`}>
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
                    <h3 className="mt-4 text-base font-extrabold leading-snug text-ink">
                      {service.title}
                    </h3>
                  </div>

                  <div className="space-y-3 p-5">
                    <p className="text-xs leading-relaxed text-slate-600">{service.description}</p>

                    <div className="space-y-1.5 border-t border-[#F0EEE8] pt-3">
                      <p className="text-[11px] font-bold text-emerald-700">
                        ✓ {service.includedTasks[0]}
                      </p>
                      <p className="text-[11px] font-semibold text-rose-600">
                        ✕ {service.excludedTasks[0]}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#F0EEE8] bg-[#FAF9F6] px-5 py-3.5">
                  <div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-xl font-black text-ink">₹{discountedPrice}</span>
                      {isPro && (
                        <span className="text-xs font-semibold text-slate-400 line-through">
                          ₹{service.fixedPrice}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] font-semibold text-pine-700">
                      {isPro ? 'Preventive Pro 15% OFF' : 'Fixed Escrow Price'}
                    </p>
                  </div>

                  <button
                    onClick={() => onSelectServiceToBook(service)}
                    className="rounded-full bg-ink px-4 py-2 text-xs font-bold text-white transition hover:bg-pine-700"
                  >
                    Book Fixed Price
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* HOME REPAIR HISTORY LOG */}
      {isHomeowner && (
        <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE5] pb-4">
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-pine-600" />
              <div>
                <h2 className="text-lg font-extrabold text-ink">Home Repair Log & Completed Receipts</h2>
                <p className="text-xs text-slate-500">
                  Permanent service record for your property — includes Before/After photo proofs & ratings.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isPro && (
                <span className="rounded-full bg-pine-50 px-3 py-1 text-xs font-bold text-pine-700">
                  Preventive Pro Record Active
                </span>
              )}
              <button
                type="button"
                onClick={() => navigate?.('/history')}
                className="rounded-xl border border-[#DFDCD4] bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-bold text-ink hover:bg-slate-100"
              >
                Open Full My Booking History →
              </button>
            </div>
          </div>

          {pastBookings.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              No completed repairs yet. Your completed bookings will appear here permanently.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-[#F0EEE8]">
              {pastBookings.map((b) => (
                <div key={b._id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-ink">
                        {b.isCustom ? b.customTitle : b.serviceId?.title}
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        {b.status}
                      </span>
                      {b.paymentMethod && b.paymentMethod !== 'PENDING' && (
                        <span className="rounded-full bg-pine-50 px-2.5 py-0.5 text-[10px] font-bold text-pine-700 border border-pine-200">
                          {b.paymentMethod === 'ONLINE_QR' ? 'Paid via Online UPI QR' : 'Paid via Cash'}
                        </span>
                      )}
                      {b.ratingQuarantined && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Dispute Rating Quarantined
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Worker: <strong>{b.technicianId?.name || 'N/A'}</strong> •{' '}
                      {new Date(b.createdAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                      {b.approvedAddOns?.length > 0 &&
                        ` • +${b.approvedAddOns.length} spare part(s)`}
                    </p>
                    {b.ratingComment && (
                      <p className="mt-1 text-xs italic text-slate-600">“{b.ratingComment}”</p>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    {(b.beforePhotoUrl || b.afterPhotoUrl) && (
                      <span className="inline-flex items-center gap-1 rounded-xl bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                        <Camera className="h-3.5 w-3.5 text-pine-600" /> Photos Saved
                      </span>
                    )}
                    <span className="text-sm font-extrabold text-ink">₹{b.totalAmount}</span>
                    {b.status === 'COMPLETED' && b.rating === null ? (
                      <button
                        onClick={() => setRatingTarget(b)}
                        className="rounded-full bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-ink hover:bg-amber-300"
                      >
                        Rate Worker
                      </button>
                    ) : b.rating ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" /> {b.rating}/5
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onBookAgain?.(b)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#DFDCD4] bg-white px-3 py-1.5 text-xs font-bold text-ink hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3 w-3" /> Book Again
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* RATING MODAL */}
      {ratingTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <h3 className="text-lg font-extrabold text-ink">Rate Your Repair Experience</h3>
            <p className="mt-1 text-xs text-slate-500">
              {ratingTarget.serviceId?.title} • Worker: {ratingTarget.technicianId?.name}
            </p>
            {ratingTarget.scopeRefusalFlag && (
              <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                Note: This booking had a Secret Code / Scope dispute. Fair ratings are welcomed, while retaliatory low ratings (&lt;3★) are automatically quarantined by FixFlow.
              </div>
            )}
            <form onSubmit={handleSubmitRating} className="mt-4 space-y-4">
              <div className="flex items-center justify-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRatingStars(star)}
                    className="p-1 transition hover:scale-110"
                  >
                    <Star
                      className={`h-8 w-8 ${
                        star <= ratingStars
                          ? 'fill-amber-400 text-amber-500'
                          : 'text-slate-300'
                      }`}
                    />
                  </button>
                ))}
              </div>
              <textarea
                rows={3}
                value={ratingComment}
                onChange={(e) => setRatingComment(e.target.value)}
                placeholder="Share how the repair went..."
                className="w-full rounded-2xl border border-[#DFDCD4] p-3 text-xs focus:border-pine-600 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRatingTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRating}
                  className="rounded-xl bg-pine-600 px-5 py-2 text-xs font-bold text-white hover:bg-pine-700"
                >
                  {submittingRating ? 'Submitting...' : 'Submit Rating'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
