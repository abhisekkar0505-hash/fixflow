import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  Clock,
  MapPin,
  KeyRound,
  Star,
  Calendar,
  Phone,
  ShieldCheck,
  Sparkles,
  PlusCircle,
  RotateCcw,
  Radio,
} from 'lucide-react';
import { apiRequest, STATUS_META, emitCrossTabSync } from '../api/client';
import LiveMap from '../components/LiveMap';
import JobChat from '../components/JobChat';
import SwiggyStepTracker from '../components/SwiggyStepTracker';
import CancelBookingModal from '../components/CancelBookingModal';

const ACTIVE_STATUSES = ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING', 'OTP_DISPUTE_HOLD'];

export default function MyBookingsPage({
  user,
  bookings = [],
  onSwitchToHomeowner,
  onUserUpdated,
  onBookingsRefresh,
  onCancelBooking,
  notify,
}) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('confirmed'); // 'confirmed' | 'cancelled' | 'completed'
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [togglingPlan, setTogglingPlan] = useState(false);
  const [togglingShareId, setTogglingShareId] = useState('');
  const [respondingAddonId, setRespondingAddonId] = useState('');
  const [ratingTarget, setRatingTarget] = useState(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  const isHomeowner = user?.role === 'homeowner';
  const isPro = user?.subscriptionPlan === 'preventive_pro';

  const confirmedBookings = useMemo(
    () => bookings.filter((b) => ACTIVE_STATUSES.includes(b.status)),
    [bookings]
  );
  const cancelledBookings = useMemo(
    () => bookings.filter((b) => b.status === 'CANCELLED'),
    [bookings]
  );
  const completedBookings = useMemo(
    () => bookings.filter((b) => b.status === 'COMPLETED'),
    [bookings]
  );

  async function handleConfirmCancel(booking, reason) {
    setCancelling(true);
    setCancelError('');
    try {
      await onCancelBooking?.(booking, reason);
      setCancelTarget(null);
      setActiveTab('cancelled');
      notify?.('Booking cancelled and moved to Cancelled tab.');
    } catch (err) {
      setCancelError(err.message || 'Could not cancel booking.');
    } finally {
      setCancelling(false);
    }
  }

  async function handleTogglePlan() {
    if (!isHomeowner) {
      await onSwitchToHomeowner?.();
      return;
    }
    setTogglingPlan(true);
    try {
      const nextPlan = isPro ? 'none' : 'preventive_pro';
      const res = await apiRequest('/api/auth/subscription', {
        method: 'PATCH',
        body: { subscriptionPlan: nextPlan },
      });
      onUserUpdated?.(res.user);
      notify?.(nextPlan === 'preventive_pro' ? 'Preventive Pro activated (15% OFF)!' : 'Plan updated.');
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setTogglingPlan(false);
    }
  }

  async function handleToggleLiveSharing(booking, nextActive) {
    setTogglingShareId(booking._id);
    try {
      if (nextActive && navigator?.geolocation) {
        await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            async (pos) => {
              try {
                await apiRequest(`/api/bookings/${booking._id}/location-sharing`, {
                  method: 'PATCH',
                  body: { active: true, lat: pos.coords.latitude, lng: pos.coords.longitude },
                });
                resolve();
              } catch (e) {
                reject(e);
              }
            },
            () => {
              apiRequest(`/api/bookings/${booking._id}/location-sharing`, {
                method: 'PATCH',
                body: { active: true },
              })
                .then(resolve)
                .catch(reject);
            },
            { enableHighAccuracy: true, timeout: 8000 }
          );
        });
      } else {
        await apiRequest(`/api/bookings/${booking._id}/location-sharing`, {
          method: 'PATCH',
          body: { active: Boolean(nextActive) },
        });
      }
      await onBookingsRefresh?.();
      emitCrossTabSync('BOOKING_SYNC', { bookingId: booking._id });
      notify?.(nextActive ? 'Live GPS sharing enabled for your assigned worker.' : 'Live GPS sharing stopped.');
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setTogglingShareId('');
    }
  }

  async function handleRespondAddOn(bookingId, decision) {
    setRespondingAddonId(bookingId);
    try {
      await apiRequest(`/api/bookings/${bookingId}/approve-addon`, {
        method: 'PATCH',
        body: { decision },
      });
      await onBookingsRefresh?.();
      emitCrossTabSync('BOOKING_SYNC', { bookingId });
      notify?.(decision === 'APPROVE' ? 'Extra work approved cleanly!' : 'Add-on declined.');
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setRespondingAddonId('');
    }
  }

  async function handleSubmitRating(e) {
    e.preventDefault();
    if (!ratingTarget) return;
    setSubmittingRating(true);
    try {
      await apiRequest(`/api/bookings/${ratingTarget._id}/rate`, {
        method: 'POST',
        body: { rating: ratingStars, comment: ratingComment },
      });
      setRatingTarget(null);
      setRatingComment('');
      setRatingStars(5);
      await onBookingsRefresh?.();
      notify?.('Thank you for rating your FixFlow repair!');
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setSubmittingRating(false);
    }
  }

  const displayedList =
    activeTab === 'confirmed'
      ? confirmedBookings
      : activeTab === 'cancelled'
      ? cancelledBookings
      : completedBookings;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      {!isHomeowner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <span>
            You are currently viewing as <strong>{user?.name}</strong> ({user?.role}). Switch to Customer mode to manage active bookings live.
          </span>
          <button
            type="button"
            onClick={onSwitchToHomeowner}
            className="rounded-full bg-ink px-4 py-1.5 font-extrabold text-white hover:bg-pine-700"
          >
            Switch to Customer View
          </button>
        </div>
      )}

      {/* Header + Plan Card */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-pine-50 px-3 py-1 text-xs font-extrabold text-pine-700">
              <ShieldCheck className="h-3.5 w-3.5" /> Interactive Booking Dashboard
            </span>
            <h1 className="mt-2 text-3xl font-black text-ink">My Bookings</h1>
            <p className="mt-1 text-xs text-slate-600">
              Track confirmed visits, share your unique 4-digit Start OTP with the worker, or cancel bookings cleanly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isHomeowner && (
              <button
                type="button"
                disabled={togglingPlan}
                onClick={handleTogglePlan}
                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-extrabold transition ${
                  isPro
                    ? 'border-pine-600 bg-pine-50 text-pine-900'
                    : 'border-[#DFDCD4] bg-[#FAF9F6] text-slate-700'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-pine-600" />
                <span>{isPro ? 'Preventive Pro: Active (15% OFF)' : 'Enable Preventive Pro (15% OFF)'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/services')}
              className="inline-flex items-center gap-1.5 rounded-full bg-pine-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Book Another Service</span>
            </button>
          </div>
        </div>

        {/* Interactive Tabs */}
        <div className="mt-6 flex flex-wrap gap-2 border-t border-[#EFECE5] pt-4">
          <button
            type="button"
            onClick={() => setActiveTab('confirmed')}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold transition ${
              activeTab === 'confirmed'
                ? 'bg-ink text-white shadow-sm'
                : 'bg-[#FAF9F6] text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Confirmed ({confirmedBookings.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cancelled')}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold transition ${
              activeTab === 'cancelled'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-[#FAF9F6] text-slate-700 hover:bg-rose-50 hover:text-rose-700'
            }`}
          >
            <XCircle className="h-3.5 w-3.5" />
            <span>Cancelled ({cancelledBookings.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-extrabold transition ${
              activeTab === 'completed'
                ? 'bg-emerald-700 text-white shadow-sm'
                : 'bg-[#FAF9F6] text-slate-700 hover:bg-emerald-50 hover:text-emerald-800'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Completed ({completedBookings.length})</span>
          </button>
        </div>
      </section>

      {/* Bookings List */}
      {displayedList.length === 0 ? (
        <div className="rounded-3xl border border-[#E5E2DA] bg-white p-10 text-center shadow-sm">
          <p className="text-base font-extrabold text-ink">
            No {activeTab} bookings yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activeTab === 'confirmed'
              ? 'Browse our fixed-price services and book a verified specialist in seconds.'
              : activeTab === 'cancelled'
              ? 'Any bookings you cancel will appear here with reason & refund confirmation.'
              : 'Completed services with digital receipts appear here.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('/services')}
            className="mt-4 rounded-full bg-pine-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-pine-700"
          >
            Browse Services &amp; Workers
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {displayedList.map((booking) => {
            const statusInfo = STATUS_META[booking.status] || {
              label: booking.status,
              color: 'bg-slate-100 text-slate-800',
            };
            const title = booking.isCustom
              ? booking.customTitle
              : booking.serviceId?.title || booking.serviceTitle || 'Home Repair Service';
            const englishAddress =
              booking.serviceLocation?.address || booking.englishAddress || 'Service Address Confirmed';
            const code = booking.bookingCode || `#${String(booking._id || '').slice(-8).toUpperCase()}`;
            const workerName =
              booking.technicianId?.name || booking.preferredTechnicianId?.name || 'Verified Specialist Matching';
            const canToggleLiveGps =
              booking.locationSource === 'gps' &&
              ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'].includes(booking.status);

            return (
              <article
                key={booking._id || code}
                className="space-y-4 rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm"
              >
                {/* Header Row */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFECE5] pb-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[#FAF9F6] border border-[#DFDCD4] px-2.5 py-0.5 font-mono text-[11px] font-bold text-ink">
                        {code}
                      </span>
                      <span className={`rounded-full border px-3 py-0.5 text-xs font-bold ${statusInfo.color}`}>
                        {statusInfo.label}
                      </span>
                      {booking.paymentMethod && booking.paymentMethod !== 'PENDING' && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
                          {booking.paymentMethod === 'ONLINE_QR' ? 'Paid via Online UPI QR' : 'Paid via Cash'}
                        </span>
                      )}
                    </div>

                    <h2 className="text-xl font-black text-ink">{title}</h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <MapPin className="h-3.5 w-3.5 text-pine-600" />
                        {englishAddress}
                      </span>
                      {booking.preferredSlot && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          {booking.preferredSlot}
                        </span>
                      )}
                      {booking.customerPhone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          {booking.customerPhone}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-500">
                      Specialist: <strong className="text-ink">{workerName}</strong>
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="rounded-2xl border border-[#ECE9E1] bg-[#FAF9F6] px-4 py-2 text-right">
                      <span className="block text-[10px] font-bold uppercase text-slate-400">
                        Total Amount
                      </span>
                      <span className="text-xl font-black text-pine-700">₹{booking.totalAmount}</span>
                    </div>

                    {ACTIVE_STATUSES.includes(booking.status) && isHomeowner && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelError('');
                          setCancelTarget(booking);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-extrabold text-rose-700 transition hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Cancel Booking</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Issue Description if provided */}
                {(booking.issueDescription || booking.customDescription) && (
                  <p className="rounded-2xl bg-[#FAF9F6] px-4 py-2.5 text-xs text-slate-700">
                    <strong>Issue Notes:</strong> {booking.issueDescription || booking.customDescription}
                  </p>
                )}

                {/* Cancelled Metadata */}
                {booking.status === 'CANCELLED' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-950">
                    <div>
                      <p className="font-extrabold">Booking Cancelled</p>
                      <p className="mt-0.5">
                        Reason: <strong>{booking.cancellationReason || 'Cancelled by customer'}</strong>
                        {booking.cancelledAt &&
                          ` • ${new Date(booking.cancelledAt).toLocaleString('en-IN')}`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-rose-800">
                        Escrow payment refunded and live location sharing stopped cleanly.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/services')}
                      className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-extrabold text-white hover:bg-pine-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Book Again</span>
                    </button>
                  </div>
                )}

                {/* Active Booking Controls: Tracker + Unique 4-Digit Start OTP + Add-on + Optional Live GPS */}
                {ACTIVE_STATUSES.includes(booking.status) && (
                  <>
                    <SwiggyStepTracker status={booking.status} />

                    <div className="grid gap-4 lg:grid-cols-12">
                      <div className="space-y-4 lg:col-span-6">
                        {booking.otpPlainForOwner && (
                          <div className="rounded-2xl border-2 border-pine-500/40 bg-pine-50/70 p-4">
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <p className="flex items-center gap-1.5 text-xs font-extrabold text-pine-900">
                                  <KeyRound className="h-4 w-4 text-pine-700" />
                                  <span>Your Unique 4-Digit Start OTP</span>
                                </p>
                                <p className="mt-1 text-[11px] text-pine-900">
                                  Share this PIN with your worker at your doorstep to begin the repair.
                                </p>
                              </div>
                              <div className="rounded-2xl bg-white px-4 py-2 font-mono text-2xl font-black tracking-[0.25em] text-pine-700 shadow-sm ring-1 ring-pine-200">
                                {booking.otpPlainForOwner}
                              </div>
                            </div>
                          </div>
                        )}

                        {booking.status === 'ADDON_PENDING' && booking.pendingAddOn && isHomeowner && (
                          <div className="space-y-2.5 rounded-2xl border-2 border-orange-300 bg-orange-50 p-4 text-xs">
                            <p className="font-extrabold text-orange-950">
                              Worker Requested Spare Part / Revised Quote
                            </p>
                            <p className="text-slate-800">
                              <strong>{booking.pendingAddOn.name}</strong> — +₹{booking.pendingAddOn.price}
                            </p>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                disabled={respondingAddonId === booking._id}
                                onClick={() => handleRespondAddOn(booking._id, 'APPROVE')}
                                className="flex-1 rounded-xl bg-pine-600 py-2 font-extrabold text-white hover:bg-pine-700"
                              >
                                Approve (+₹{booking.pendingAddOn.price})
                              </button>
                              <button
                                type="button"
                                disabled={respondingAddonId === booking._id}
                                onClick={() => handleRespondAddOn(booking._id, 'DECLINE')}
                                className="flex-1 rounded-xl border border-rose-300 bg-white py-2 font-extrabold text-rose-700 hover:bg-rose-50"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        )}

                        {canToggleLiveGps && isHomeowner && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E5E2DA] bg-[#FAF9F6] p-3.5 text-xs">
                            <div className="flex items-center gap-2">
                              <Radio
                                className={`h-4 w-4 ${
                                  booking.locationSharingActive ? 'animate-pulse text-emerald-600' : 'text-slate-400'
                                }`}
                              />
                              <span className="font-bold text-ink">
                                {booking.locationSharingActive
                                  ? 'Live Location Sharing Active'
                                  : 'Live Location Sharing Paused'}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={togglingShareId === booking._id}
                              onClick={() => handleToggleLiveSharing(booking, !booking.locationSharingActive)}
                              className={`rounded-xl px-3.5 py-1.5 font-extrabold transition ${
                                booking.locationSharingActive
                                  ? 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                                  : 'bg-pine-600 text-white hover:bg-pine-700'
                              }`}
                            >
                              {booking.locationSharingActive ? 'Stop Sharing Location' : 'Share Live Location'}
                            </button>
                          </div>
                        )}

                        <JobChat booking={booking} currentUser={user} onBookingUpdated={onBookingsRefresh} />
                      </div>

                      <div className="lg:col-span-6">
                        <LiveMap
                          homeCoords={
                            booking.locationSharingActive && booking.liveLocationConsent
                              ? booking.userLiveLocation?.coordinates || booking.serviceLocation?.coordinates
                              : null
                          }
                          techCoords={booking.technicianId?.location?.coordinates}
                          homeLabel={englishAddress}
                          techLabel={workerName}
                          locationSharingActive={Boolean(
                            booking.locationSharingActive &&
                              booking.liveLocationConsent &&
                              booking.locationSource === 'gps'
                          )}
                          userLiveUpdatedAt={booking.userLiveLocation?.updatedAt}
                          heightClass="h-56"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* Completed Rating & Rebook */}
                {booking.status === 'COMPLETED' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
                    <div>
                      <p className="font-extrabold text-emerald-950">Repair Completed &amp; Receipt Issued</p>
                      {booking.rating ? (
                        <p className="mt-0.5 font-bold text-amber-700">
                          Your Rating: ★ {booking.rating}/5 {booking.ratingComment ? `— "${booking.ratingComment}"` : ''}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-slate-600">Share feedback to reward verified craftmanship.</p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      {!booking.rating && isHomeowner && (
                        <button
                          type="button"
                          onClick={() => {
                            setRatingTarget(booking);
                            setRatingStars(5);
                            setRatingComment('');
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3.5 py-2 font-extrabold text-amber-800 hover:bg-amber-50"
                        >
                          <Star className="h-3.5 w-3.5" />
                          <span>Rate Repair</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate('/services')}
                        className="inline-flex items-center gap-1 rounded-full bg-pine-600 px-4 py-2 font-extrabold text-white hover:bg-pine-700"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Book Again</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Cancel Booking Confirmation Modal */}
      <CancelBookingModal
        booking={cancelTarget}
        busy={cancelling}
        error={cancelError}
        onClose={() => !cancelling && setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
      />

      {/* Rating Modal */}
      {ratingTarget && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSubmitRating}
            className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-2xl"
          >
            <h3 className="text-lg font-black text-ink">Rate Your Repair Experience</h3>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRatingStars(star)}
                  className={`rounded-xl px-3 py-2 text-sm font-black transition ${
                    ratingStars >= star ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  ★ {star}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={ratingComment}
              onChange={(e) => setRatingComment(e.target.value)}
              placeholder="Write a quick note about work quality..."
              className="w-full rounded-xl border border-[#DFDCD4] p-3 text-xs text-ink"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRatingTarget(null)}
                className="flex-1 rounded-xl border border-[#DFDCD4] py-2 text-xs font-bold text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingRating}
                className="flex-1 rounded-xl bg-pine-600 py-2 text-xs font-extrabold text-white"
              >
                {submittingRating ? 'Submitting...' : 'Submit Rating'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
