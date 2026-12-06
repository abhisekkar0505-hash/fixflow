import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Radio,
  ShieldAlert,
  ShieldCheck,
  MapPin,
  Navigation,
  Camera,
  KeyRound,
  AlertTriangle,
  PlusCircle,
  CheckCircle2,
  XCircle,
  Wrench,
  QrCode,
  Banknote,
  X,
} from 'lucide-react';
import {
  apiRequest,
  API_BASE,
  TRADE_META,
  STATUS_META,
  createDemoSnapshotFile,
  emitCrossTabSync,
  estimateEtaMins,
} from '../api/client';
import LiveMap from './LiveMap';
import JobChat from './JobChat';
import LocationSelectorBar from './LocationSelectorBar';
import { buildGoogleMapsDirectionsUrl } from '../utils/locationUtils';

export default function WorkerDashboard({
  user,
  availableJobs,
  assignedBookings,
  onUserUpdated,
  onBookingsRefresh,
  notify,
}) {
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [beforeFiles, setBeforeFiles] = useState({});
  const [afterFiles, setAfterFiles] = useState({});
  const [otpInputs, setOtpInputs] = useState({});
  const [otpErrors, setOtpErrors] = useState({});
  const [paymentModalBooking, setPaymentModalBooking] = useState(null);
  const [selectedAddOns, setSelectedAddOns] = useState({});
  const [quoteDescriptions, setQuoteDescriptions] = useState({});
  const [quoteAmounts, setQuoteAmounts] = useState({});
  const [disputeReasons, setDisputeReasons] = useState({});
  const [showDisputeBox, setShowDisputeBox] = useState({});

  const tradeMeta = TRADE_META[user.tradeRole] || { label: user.tradeRole };
  const activeJobs = assignedBookings.filter((b) =>
    ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING', 'OTP_DISPUTE_HOLD'].includes(b.status)
  );
  const completedJobs = assignedBookings.filter((b) => b.status === 'COMPLETED');
  const cancelledJobs = assignedBookings.filter((b) => b.status === 'CANCELLED');

  async function handleToggleOnline() {
    setTogglingOnline(true);
    try {
      const res = await apiRequest('/api/auth/online-status', {
        method: 'PATCH',
        body: { isOnline: !user.isOnline },
      });
      onUserUpdated(res.user);
      await onBookingsRefresh();
      notify(res.user.isOnline ? 'You are now ONLINE and receiving nearby alerts.' : 'You are now OFFLINE.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setTogglingOnline(false);
    }
  }

  async function handleAcceptJob(bookingId) {
    setBusyId(bookingId);
    try {
      await apiRequest(`/api/bookings/${bookingId}/accept`, { method: 'PATCH' });
      await onBookingsRefresh();
      emitCrossTabSync('BOOKING_ACCEPTED', { bookingId });
      notify('Job locked exclusively to you! Head to customer location.');
    } catch (err) {
      notify(err.message, 'error');
      await onBookingsRefresh();
    } finally {
      setBusyId('');
    }
  }

  async function handleRejectJob(bookingId) {
    setBusyId(bookingId);
    try {
      await apiRequest(`/api/bookings/${bookingId}/reject`, { method: 'PATCH' });
      await onBookingsRefresh();
      emitCrossTabSync('BOOKING_REJECTED', { bookingId });
      notify('Job declined and removed from your feed.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleArrive(bookingId) {
    setBusyId(bookingId);
    const sendArrival = async (lat, lng) => {
      try {
        const res = await apiRequest(`/api/bookings/${bookingId}/arrive`, {
          method: 'PATCH',
          body: { lat, lng },
        });
        await onBookingsRefresh();
        const meRes = await apiRequest('/api/auth/me');
        onUserUpdated(meRes.user);
        notify(`Arrival verified within real GPS geofence (${res.distanceMeters}m).`);
      } catch (err) {
        notify(err.message, 'error');
      } finally {
        setBusyId('');
      }
    };

    if (navigator?.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          sendArrival(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          const coords = user?.location?.coordinates;
          if (coords && coords.length === 2) {
            sendArrival(coords[1], coords[0]);
          } else {
            setBusyId('');
            notify('Real GPS permission is required or confirm your location above first.', 'error');
          }
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
      );
    } else {
      const coords = user?.location?.coordinates;
      if (coords && coords.length === 2) {
        sendArrival(coords[1], coords[0]);
      } else {
        setBusyId('');
        notify('Browser geolocation unavailable.', 'error');
      }
    }
  }

  async function handleProposeRevisedQuote(bookingId) {
    const description = (quoteDescriptions[bookingId] || '').trim();
    const price = Number(quoteAmounts[bookingId]);
    if (!description || !Number.isFinite(price) || price < 50) {
      notify('Enter a clear description and a valid quote amount (min ₹50).', 'error');
      return;
    }
    setBusyId(bookingId);
    try {
      await apiRequest(`/api/bookings/${bookingId}/propose-price`, {
        method: 'POST',
        body: { description, price },
      });
      setQuoteDescriptions((prev) => ({ ...prev, [bookingId]: '' }));
      setQuoteAmounts((prev) => ({ ...prev, [bookingId]: '' }));
      await onBookingsRefresh();
      notify('Revised quote sent to customer! Waiting for customer approval before work proceeds.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleUploadBeforePhoto(bookingId, useDemoSnapshot = false) {
    setBusyId(bookingId);
    try {
      let file = beforeFiles[bookingId];
      if (!file && useDemoSnapshot) {
        file = await createDemoSnapshotFile('Before Repair Condition', '#0D7A62');
      }
      if (!file) {
        notify('Please choose a Before Photo or click "Quick Test Snapshot".', 'error');
        setBusyId('');
        return;
      }
      const fd = new FormData();
      fd.append('photo', file);
      await apiRequest(`/api/bookings/${bookingId}/before-photo`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      await onBookingsRefresh();
      notify('Before Photo saved! Repair status is now IN PROGRESS.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleRequestAddOn(booking) {
    const addOnName =
      selectedAddOns[booking._id] || booking.serviceId?.allowedAddOns?.[0]?.name;
    if (!addOnName) {
      notify('Select an approved spare part from the rate card.', 'error');
      return;
    }
    setBusyId(booking._id);
    try {
      await apiRequest(`/api/bookings/${booking._id}/addon`, {
        method: 'POST',
        body: { addOnName },
      });
      await onBookingsRefresh();
      notify(`Spare part request sent to customer for approval!`);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleVerifyStartOtp(bookingId) {
    const otp = (otpInputs[bookingId] || '').trim();
    if (!/^\d{4}$/.test(otp)) {
      const msg = 'Enter the valid 4-digit Start OTP from the customer.';
      setOtpErrors((prev) => ({ ...prev, [bookingId]: msg }));
      notify(msg, 'error');
      return;
    }
    setBusyId(bookingId);
    setOtpErrors((prev) => ({ ...prev, [bookingId]: '' }));
    try {
      await apiRequest(`/api/bookings/${bookingId}`, {
        method: 'PATCH',
        body: { status: 'IN_PROGRESS', otp },
      });
      setOtpInputs((prev) => ({ ...prev, [bookingId]: '' }));
      await onBookingsRefresh();
      emitCrossTabSync('BOOKING_OTP_VERIFIED', { bookingId });
      notify('Start OTP verified! Status is now In Progress.');
    } catch (err) {
      setOtpErrors((prev) => ({ ...prev, [bookingId]: err.message }));
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleCollectPayment(booking, paymentMethod) {
    setBusyId(booking._id);
    try {
      await apiRequest(`/api/bookings/${booking._id}`, {
        method: 'PATCH',
        body: { status: 'COMPLETED', paymentMethod },
      });
      setPaymentModalBooking(null);
      const meRes = await apiRequest('/api/auth/me');
      onUserUpdated(meRes.user);
      await onBookingsRefresh();
      emitCrossTabSync('BOOKING_COMPLETED', { bookingId: booking._id, paymentMethod });
      notify(
        paymentMethod === 'ONLINE_QR'
          ? `Online QR payment confirmed! ₹${booking.totalAmount} settled & digital receipt synced.`
          : `Cash collection confirmed! ₹${booking.totalAmount} settled & digital receipt synced.`
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleCompleteWithOtp(bookingId, useDemoSnapshot = false) {
    const otp = (otpInputs[bookingId] || '').trim();
    if (!/^\d{4}$/.test(otp)) {
      notify('Enter the customer’s 4-digit Secret Code first.', 'error');
      return;
    }
    setBusyId(bookingId);
    try {
      let file = afterFiles[bookingId];
      if (!file && useDemoSnapshot) {
        file = await createDemoSnapshotFile('After Repair Completed', '#0F9D7A');
      }
      if (!file) {
        notify('Select an After Photo or use "Quick After Snapshot + Complete".', 'error');
        setBusyId('');
        return;
      }
      const fd = new FormData();
      fd.append('photo', file);
      fd.append('otp', otp);
      await apiRequest(`/api/bookings/${bookingId}/complete`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      const meRes = await apiRequest('/api/auth/me');
      onUserUpdated(meRes.user);
      await onBookingsRefresh();
      notify('4-Digit Secret Code verified! Escrow payout released to your account.');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleDisputeOtp(bookingId, useDemoSnapshot = false) {
    setBusyId(bookingId);
    try {
      let file = afterFiles[bookingId];
      if (!file && useDemoSnapshot) {
        file = await createDemoSnapshotFile('After Repair — Scope Dispute Proof', '#D95D39');
      }
      if (!file) {
        notify('Upload the After Photo (or use Quick Snapshot) to escalate dispute to Manager.', 'error');
        setBusyId('');
        return;
      }
      const fd = new FormData();
      fd.append('photo', file);
      fd.append(
        'reason',
        disputeReasons[bookingId] ||
          'Customer demanded unbooked free extra work and refused to share the 4-digit Secret Code.'
      );
      await apiRequest(`/api/bookings/${bookingId}/dispute-otp`, {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      await onBookingsRefresh();
      notify(
        'Dispute escalated to Manager with After Photo proof! Payment frozen & unfair rating shield active.',
        'warning'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6">
      {/* Worker Header */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-pine-50 px-3 py-1 text-xs font-extrabold text-pine-700">
              {tradeMeta.label} Specialist
            </span>
            {user.isVerified ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" /> KYC Verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                <ShieldAlert className="h-3.5 w-3.5" /> Pending Manager KYC Approval
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-ink">
            Field Dashboard — {user.name}
          </h1>
          <p className="text-xs text-slate-600">
            ★ {user.ratingAverage} rating • {user.completedJobsCount} completed jobs • Base: {user.addressLabel}
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-2xl border border-[#E6E3DC] bg-[#FAF9F6] px-4 py-3">
          <div>
            <p className="text-xs font-extrabold text-ink">
              {user.isOnline ? 'Online — Radar Active' : 'Offline — Paused'}
            </p>
            <p className="text-[11px] text-slate-500">Toggle availability for Jaipur alerts</p>
          </div>
          <button
            onClick={handleToggleOnline}
            disabled={togglingOnline}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition ${
              user.isOnline ? 'bg-pine-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`h-5 w-5 transform rounded-full bg-white shadow transition ${
                user.isOnline ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* Live Worker GPS / Area Selector */}
      <LocationSelectorBar
        user={user}
        onUserUpdated={onUserUpdated}
        onLocationSaved={onBookingsRefresh}
        notify={notify}
        title="Your Live Worker GPS Location (Determines Nearby Jobs Within 15 km)"
      />

      {/* KYC Gate Warning */}
      {!user.isVerified && (
        <div className="rounded-3xl border-2 border-amber-300 bg-amber-50 p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
            <div>
              <h2 className="text-base font-extrabold text-amber-950">
                KYC Approval Required Before Accepting Jobs
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-amber-900">
                FixFlow blocks unverified workers from receiving customer bookings to eliminate repeat repair failures. Switch to <strong>Admin Evaluator</strong> in the top bar and click <strong>Approve KYC</strong> for {user.name} — this screen will unlock immediately in real time!
              </p>
            </div>
          </div>
        </div>
      )}

      {/* INCOMING GEO-RADAR JOB ALERTS */}
      <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between border-b border-[#EFECE5] pb-3">
          <div className="flex items-center gap-2">
            <Radio className="h-5 w-5 animate-pulse text-pine-600" />
            <h2 className="text-lg font-extrabold text-ink">
              Live Geo-Radar Job Alerts ({availableJobs.length})
            </h2>
          </div>
          <span className="text-xs text-slate-500">
            First worker to click Accept locks the job atomically
          </span>
        </div>

        {availableJobs.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            {user.isVerified && user.isOnline
              ? `No open ${tradeMeta.label} jobs within 15km right now. Book a job as Homeowner to watch it pop up here live!`
              : 'Go Online (and complete KYC verification) to receive nearby job alerts.'}
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {availableJobs.map((job) => {
              const jobTitle = job.isCustom ? job.customTitle : job.serviceId?.title || 'Repair Request';
              return (
                <div
                  key={job._id}
                  className="flex flex-col justify-between rounded-2xl border-2 border-pine-500/30 bg-pine-50/40 p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded-full bg-pine-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                          {job.preferredTechnicianId ? 'DIRECTLY BOOKED' : 'NEW JOB ALERT'}
                        </span>
                        {job.isCustom && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                            CUSTOM PROBLEM
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-pine-700">
                        {Number.isFinite(job.distanceMeters)
                          ? `${(job.distanceMeters / 1000).toFixed(1)} km • ~${estimateEtaMins(job.distanceMeters)}m ETA`
                          : 'English Address'}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-extrabold text-ink">{jobTitle}</h3>
                    {job.bookingCode && (
                      <p className="mt-0.5 font-mono text-[11px] font-bold text-slate-500">
                        {job.bookingCode}{job.preferredSlot ? ` • ${job.preferredSlot}` : ''}
                      </p>
                    )}
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-pine-600" /> {job.serviceLocation?.address}
                    </p>
                    {job.issueDescription && (
                      <p className="mt-1.5 rounded-xl bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-700">
                        <strong>Issue:</strong> {job.issueDescription}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-slate-500">
                      Customer: <strong>{job.homeownerId?.name}</strong> • Escrow Value:{' '}
                      <strong className="text-ink">₹{job.totalAmount}</strong>
                    </p>

                    {job.isCustom && job.customDescription && (
                      <div className="mt-2.5 rounded-xl border border-amber-200 bg-white/90 p-2.5 text-xs text-slate-700">
                        <p className="font-bold text-amber-950">Problem Details:</p>
                        <p className="mt-0.5">{job.customDescription}</p>
                        {job.additionalInstructions && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            <strong>Note:</strong> {job.additionalInstructions}
                          </p>
                        )}
                      </div>
                    )}

                    {job.customPhotoUrls?.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {job.customPhotoUrls.map((url) => (
                          <img
                            key={url}
                            src={`${API_BASE}${url}`}
                            alt="Customer issue"
                            className="h-14 w-16 rounded-lg border border-[#DFDCD4] object-cover"
                          />
                        ))}
                      </div>
                    )}

                    {(job.requestedExtraWork?.length > 0 || job.extraWorkNote) && (
                      <p className="mt-2 text-[11px] font-semibold text-pine-900">
                        Extra Work:{' '}
                        {job.requestedExtraWork?.map((e) => e.name).join(', ')}{' '}
                        {job.extraWorkNote ? `• "${job.extraWorkNote}"` : ''}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleAcceptJob(job._id)}
                      disabled={busyId === job._id}
                      className="flex-1 rounded-xl bg-ink py-2.5 text-xs font-extrabold text-white transition hover:bg-pine-700 disabled:opacity-60"
                    >
                      {busyId === job._id ? 'Locking...' : `Accept (₹${job.totalAmount})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectJob(job._id)}
                      disabled={busyId === job._id}
                      className="rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-xs font-extrabold text-rose-700 transition hover:bg-rose-50 disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ACTIVE ASSIGNED JOBS */}
      {activeJobs.map((booking) => {
        const statusInfo = STATUS_META[booking.status] || {
          label: booking.status,
          color: 'bg-slate-100 text-slate-800',
        };
        const allowedAddOns = booking.serviceId?.allowedAddOns || [];

        return (
          <section
            key={booking._id}
            className="space-y-5 rounded-3xl border border-[#DFDCD4] bg-white p-6 shadow-sm"
          >
            {/* BOLD RED SCOPE-LOCK WARNING BANNER */}
            <div className="flex items-start gap-3 rounded-2xl border-2 border-rose-500 bg-rose-50 p-4 text-rose-950">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-rose-700">
                  STRICT SCOPE-LOCK WARNING — PROTECT YOUR TIME & PAYOUT
                </p>
                <p className="mt-0.5 text-xs font-semibold">
                  You are authorized ONLY for the booked task: <strong>{booking.serviceId?.title}</strong>. Do NOT perform unbooked free extra work. If a customer pressures you or withholds the 4-digit Secret Code, upload your After Photo and click "Customer Refusing Secret Code".
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-block rounded-full border px-3 py-1 text-xs font-bold ${statusInfo.color}`}>
                    {statusInfo.label}
                  </span>
                  {booking.isCustom && (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                      Custom Problem Request
                    </span>
                  )}
                </div>
                <h2 className="mt-2 text-xl font-extrabold text-ink">
                  {booking.isCustom ? booking.customTitle : booking.serviceId?.title || 'Service Booking'}
                </h2>
                {booking.bookingCode && (
                  <p className="mt-0.5 font-mono text-[11px] font-bold text-slate-500">
                    {booking.bookingCode}{booking.preferredSlot ? ` • ${booking.preferredSlot}` : ''}
                  </p>
                )}
                <p className="text-xs text-slate-600">
                  Customer: <strong>{booking.homeownerId?.name}</strong> ({booking.customerPhone || booking.homeownerId?.phone}) •{' '}
                  {booking.serviceLocation?.address}
                </p>
                {booking.issueDescription && (
                  <p className="mt-1 text-xs text-slate-700">
                    <strong>Issue Details:</strong> {booking.issueDescription}
                  </p>
                )}
                {buildGoogleMapsDirectionsUrl(booking) && (
                  <a
                    href={buildGoogleMapsDirectionsUrl(booking)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-pine-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    <span>Navigate (Google Maps)</span>
                  </a>
                )}
              </div>
              <div className="rounded-2xl bg-[#FAF9F6] px-4 py-2.5 text-right border border-[#ECE9E1]">
                <p className="text-[11px] font-semibold text-slate-500">Escrow Job Value</p>
                <p className="text-2xl font-black text-pine-700">₹{booking.totalAmount}</p>
              </div>
            </div>

            {/* Custom Description / Extra Work Banner */}
            {(booking.isCustom || booking.requestedExtraWork?.length > 0 || booking.extraWorkNote) && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs space-y-2">
                {booking.isCustom && (
                  <>
                    <p className="font-extrabold text-amber-950">Customer Custom Problem Details</p>
                    <p className="text-slate-800">{booking.customDescription}</p>
                    {booking.additionalInstructions && (
                      <p className="text-slate-700">
                        <strong>Instructions:</strong> {booking.additionalInstructions}
                      </p>
                    )}
                    {booking.customPhotoUrls?.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {booking.customPhotoUrls.map((url) => (
                          <img
                            key={url}
                            src={`${API_BASE}${url}`}
                            alt="Uploaded customer issue"
                            className="h-20 w-24 rounded-xl border border-amber-200 object-cover"
                          />
                        ))}
                      </div>
                    )}
                  </>
                )}
                {booking.requestedExtraWork?.length > 0 && (
                  <p className="font-semibold text-pine-900">
                    ✅ Pre-Booked Additional Work:{' '}
                    {booking.requestedExtraWork.map((e) => `${e.name} (+₹${e.price})`).join(', ')}
                  </p>
                )}
                {booking.extraWorkNote && (
                  <p className="text-slate-800">
                    <strong>Additional Assessment Note:</strong> {booking.extraWorkNote}
                  </p>
                )}
              </div>
            )}

            {/* Scope Reminder Grid */}
            {!booking.isCustom && booking.serviceId && (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl bg-emerald-50/60 p-3.5 text-xs">
                  <p className="font-extrabold text-emerald-900">✅ Authorized Work</p>
                  <ul className="mt-1.5 space-y-1 text-emerald-950">
                    {booking.serviceId.includedTasks?.map((t) => (
                      <li key={t} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-2xl bg-rose-50/60 p-3.5 text-xs">
                  <p className="font-extrabold text-rose-900">❌ Strictly Refused</p>
                  <ul className="mt-1.5 space-y-1 text-rose-950">
                    {booking.serviceId.excludedTasks?.map((t) => (
                      <li key={t} className="flex items-start gap-1.5">
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left Action Stepper */}
              <div className="space-y-4 lg:col-span-6">
                {/* STEP 1: REAL GPS GEOFENCE ARRIVAL */}
                {booking.status === 'ASSIGNED' && (
                  <div className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/60 p-4">
                    <h3 className="text-sm font-extrabold text-ink">
                      Step 1: Travel &amp; Mark Doorstep Arrival (&le; 150m GPS)
                    </h3>
                    <p className="text-xs text-slate-600">
                      Use &ldquo;Navigate to Customer&rdquo; on the map to reach the location, then confirm arrival — or verify the Start OTP directly once with the customer.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleArrive(booking._id)}
                      disabled={busyId === booking._id}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-sky-800 disabled:opacity-60"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      {busyId === booking._id ? 'Verifying Real GPS...' : 'Mark Arrived (Verify GPS)'}
                    </button>
                  </div>
                )}

                {/* STEP 2: ENTER CUSTOMER 4-DIGIT START OTP (NEVER DISPLAYED TO WORKER) */}
                {['ASSIGNED', 'ARRIVED'].includes(booking.status) && (
                  <div className="space-y-3 rounded-2xl border-2 border-pine-500/40 bg-pine-50/60 p-4">
                    <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                      <KeyRound className="h-4 w-4 text-pine-700" />
                      Step 2: Enter Customer&apos;s 4-Digit Start OTP to Begin Work
                    </h3>
                    <p className="text-xs text-slate-600">
                      Ask the customer for the unique 4-digit Start OTP shown on their screen. Status moves to <strong>In Progress</strong> only after backend PIN verification.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={otpInputs[booking._id] || ''}
                        onChange={(e) => {
                          setOtpErrors((prev) => ({ ...prev, [booking._id]: '' }));
                          setOtpInputs((prev) => ({
                            ...prev,
                            [booking._id]: e.target.value.replace(/\D/g, ''),
                          }));
                        }}
                        placeholder="4-Digit PIN"
                        className="w-44 rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-center font-mono text-sm font-black tracking-widest placeholder:tracking-normal placeholder:font-semibold focus:border-pine-600 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleVerifyStartOtp(booking._id)}
                        disabled={busyId === booking._id}
                        className="flex-1 rounded-xl bg-pine-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-60"
                      >
                        {busyId === booking._id ? 'Verifying PIN...' : 'Verify Start OTP & Begin Work'}
                      </button>
                    </div>
                    {otpErrors[booking._id] && (
                      <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
                        {otpErrors[booking._id]}
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 2B (OPTIONAL): UPLOAD BEFORE REPAIR PHOTO */}
                {booking.status === 'ARRIVED' && !booking.beforePhotoUrl && (
                  <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
                    <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                      <Camera className="h-4 w-4 text-indigo-600" />
                      Optional Before-Work Condition Proof Photo
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) =>
                          setBeforeFiles((prev) => ({ ...prev, [booking._id]: e.target.files?.[0] }))
                        }
                        className="block flex-1 text-xs text-slate-600 file:mr-2 file:rounded-xl file:border-0 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-ink"
                      />
                      <button
                        type="button"
                        onClick={() => handleUploadBeforePhoto(booking._id, false)}
                        disabled={busyId === booking._id || !beforeFiles[booking._id]}
                        className="rounded-xl bg-ink px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                      >
                        Save Photo
                      </button>
                    </div>
                  </div>
                )}

                {/* PROPOSE REVISED QUOTE (Also available immediately upon arrival or during work) */}
                {['ARRIVED', 'IN_PROGRESS'].includes(booking.status) && (
                  <div className="rounded-2xl border border-[#E3E0D8] bg-[#FAF9F6] p-4 space-y-2.5">
                    <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                      <PlusCircle className="h-4 w-4 text-amber-600" />
                      Propose Revised Quote (Extra / Custom Work Assessment)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      If extra repairs or custom parts are needed after inspection, propose a transparent amount. Work cannot proceed until the customer approves in-app.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={quoteDescriptions[booking._id] || ''}
                        onChange={(e) =>
                          setQuoteDescriptions((prev) => ({ ...prev, [booking._id]: e.target.value }))
                        }
                        placeholder="Work description (e.g., Concealed valve kit replacement)"
                        className="min-w-[180px] flex-1 rounded-xl border border-[#DFDCD4] bg-white px-3 py-1.5 text-xs"
                      />
                      <input
                        type="number"
                        min={50}
                        value={quoteAmounts[booking._id] || ''}
                        onChange={(e) =>
                          setQuoteAmounts((prev) => ({ ...prev, [booking._id]: e.target.value }))
                        }
                        placeholder="₹ Amount"
                        className="w-24 rounded-xl border border-[#DFDCD4] bg-white px-3 py-1.5 text-xs font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => handleProposeRevisedQuote(booking._id)}
                        disabled={busyId === booking._id}
                        className="rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-amber-700"
                      >
                        Send Quote
                      </button>
                    </div>
                  </div>
                )}

                {booking.status === 'ADDON_PENDING' && booking.pendingAddOn && (
                  <div className="rounded-2xl border border-orange-300 bg-orange-50 p-4 text-xs font-bold text-orange-950">
                    ⏳ Waiting for customer approval on: {booking.pendingAddOn.name} (+₹
                    {booking.pendingAddOn.price}). Do not perform extra work until approved in-app.
                  </div>
                )}

                {/* STEP 3: SPARE PARTS + AFTER PHOTO + 4-DIGIT OTP OR DISPUTE */}
                {(booking.status === 'IN_PROGRESS' || booking.status === 'ADDON_PENDING') && (
                  <div className="space-y-4">
                    {/* Approved Spare Parts Rate Card */}
                    {allowedAddOns.length > 0 && (
                      <div className="rounded-2xl border border-[#E3E0D8] bg-[#FAF9F6] p-4">
                      <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                        <Wrench className="h-4 w-4 text-pine-600" />
                        Approved Spare Parts Rate Card (No Cash Haggling)
                      </h3>
                      {booking.status === 'ADDON_PENDING' ? (
                        <p className="mt-2 rounded-xl bg-orange-100 px-3 py-2 text-xs font-bold text-orange-900">
                          Waiting for customer approval on: {booking.pendingAddOn?.name} (₹
                          {booking.pendingAddOn?.price})...
                        </p>
                      ) : (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <select
                            value={selectedAddOns[booking._id] || allowedAddOns[0]?.name || ''}
                            onChange={(e) =>
                              setSelectedAddOns((prev) => ({
                                ...prev,
                                [booking._id]: e.target.value,
                              }))
                            }
                            className="flex-1 rounded-xl border border-[#DFDCD4] bg-white px-3 py-2 text-xs font-semibold"
                          >
                            {allowedAddOns.map((a) => (
                              <option key={a.name} value={a.name}>
                                {a.name} — ₹{a.price} (Fixed)
                              </option>
                            ))}
                          </select>
                          <button
                            onClick={() => handleRequestAddOn(booking)}
                            disabled={busyId === booking._id || allowedAddOns.length === 0}
                            className="inline-flex items-center gap-1 rounded-xl bg-ink px-4 py-2 text-xs font-bold text-white hover:bg-pine-700"
                          >
                            <PlusCircle className="h-3.5 w-3.5" /> Request Approval
                          </button>
                        </div>
                      )}
                    </div>
                    )}

                    {/* Finish Work & Open Company QR / Cash Payment Collection Panel */}
                    <div className="space-y-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-emerald-950">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          Step 3: Finish Work &amp; Collect Payment (₹{booking.totalAmount})
                        </h3>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-800">
                          OTP Verified
                        </span>
                      </div>
                      <p className="text-xs text-emerald-900">
                        Once repair/service work is complete, open the settlement panel to display FixFlow&apos;s Company UPI QR Code or confirm Cash payment.
                      </p>
                      <button
                        type="button"
                        disabled={busyId === booking._id || booking.status === 'ADDON_PENDING'}
                        onClick={() => setPaymentModalBooking(booking)}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-pine-600 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-pine-700 disabled:opacity-50"
                      >
                        <QrCode className="h-4 w-4" />
                        Finish Work &amp; Collect Payment (₹{booking.totalAmount})
                      </button>
                    </div>

                    {/* OTP HOSTAGE OVERRIDE */}
                    <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
                      <button
                        type="button"
                        onClick={() =>
                          setShowDisputeBox((prev) => ({
                            ...prev,
                            [booking._id]: !prev[booking._id],
                          }))
                        }
                        className="flex w-full items-center justify-between text-left text-xs font-extrabold text-rose-800"
                      >
                        <span>⚠️ Customer Refusing Secret Code — Report Problem</span>
                        <span>{showDisputeBox[booking._id] ? 'Hide' : 'Open'}</span>
                      </button>
                      {showDisputeBox[booking._id] && (
                        <div className="mt-3 space-y-2.5">
                          <textarea
                            rows={2}
                            value={disputeReasons[booking._id] || ''}
                            onChange={(e) =>
                              setDisputeReasons((prev) => ({
                                ...prev,
                                [booking._id]: e.target.value,
                              }))
                            }
                            placeholder="Explain what happened (e.g., Customer demanded free tile cutting and refused 4-digit code)"
                            className="w-full rounded-xl border border-rose-200 bg-white p-2.5 text-xs"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => handleDisputeOtp(booking._id, false)}
                              disabled={busyId === booking._id || !afterFiles[booking._id]}
                              className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
                            >
                              Submit Selected After Photo & Report
                            </button>
                            <button
                              onClick={() => handleDisputeOtp(booking._id, true)}
                              disabled={busyId === booking._id}
                              className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                            >
                              📸 Capture After Proof & Escalate to Manager
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {booking.status === 'OTP_DISPUTE_HOLD' && (
                  <div className="rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-900">
                    <p className="font-extrabold">Escalated to Manager Audit</p>
                    <p className="mt-1">
                      Your Before & After photos have been sent to the FixFlow Manager. Once verified, ₹
                      {booking.totalAmount} will be released to you and unfair ratings stay quarantined.
                    </p>
                  </div>
                )}

                {/* Uploaded Photos Preview */}
                {(booking.beforePhotoUrl || booking.afterPhotoUrl) && (
                  <div className="grid grid-cols-2 gap-3">
                    {booking.beforePhotoUrl && (
                      <div className="overflow-hidden rounded-2xl border border-[#E5E2DA]">
                        <img
                          src={booking.beforePhotoUrl}
                          alt="Before"
                          className="h-28 w-full object-cover"
                        />
                        <p className="px-2.5 py-1 text-[11px] font-bold text-slate-600">Before Photo</p>
                      </div>
                    )}
                    {booking.afterPhotoUrl && (
                      <div className="overflow-hidden rounded-2xl border border-[#E5E2DA]">
                        <img
                          src={booking.afterPhotoUrl}
                          alt="After"
                          className="h-28 w-full object-cover"
                        />
                        <p className="px-2.5 py-1 text-[11px] font-bold text-pine-700">After Photo</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right Map & Chat */}
              <div className="space-y-4 lg:col-span-6">
                <LiveMap
                  homeCoords={
                    booking.locationSource !== 'manual' &&
                    booking.locationSharingActive &&
                    booking.liveLocationConsent
                      ? booking.userLiveLocation?.coordinates || booking.serviceLocation?.coordinates || null
                      : null
                  }
                  techCoords={user.location?.coordinates}
                  homeLabel={booking.serviceLocation?.address}
                  techLabel={`${user.name} (You)`}
                  locationSharingActive={Boolean(
                    booking.locationSource !== 'manual' &&
                      booking.locationSharingActive &&
                      booking.liveLocationConsent &&
                      (booking.userLiveLocation?.coordinates?.length === 2 ||
                        booking.serviceLocation?.coordinates?.length === 2)
                  )}
                  userLiveUpdatedAt={booking.userLiveLocation?.updatedAt}
                  showNavigateButton={Boolean(
                    booking.locationSource !== 'manual' &&
                      booking.locationSharingActive &&
                      booking.liveLocationConsent &&
                      (booking.userLiveLocation?.coordinates?.length === 2 ||
                        booking.serviceLocation?.coordinates?.length === 2)
                  )}
                  heightClass="h-56"
                />
                {!booking.locationSharingActive && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                    Customer live GPS is currently paused/disabled. Confirmed address: <strong>{booking.serviceLocation?.address}</strong>
                  </p>
                )}
                <JobChat booking={booking} currentUser={user} onBookingUpdated={onBookingsRefresh} />
              </div>
            </div>
          </section>
        );
      })}

      {/* Worker Completed History */}
      {completedJobs.length > 0 && (
        <section className="rounded-3xl border border-[#E5E2DA] bg-white p-6 shadow-sm">
          <h2 className="text-lg font-extrabold text-ink">Completed Payouts ({completedJobs.length})</h2>
          <div className="mt-3 divide-y divide-[#F0EEE8]">
            {completedJobs.map((b) => (
              <div key={b._id} className="flex items-center justify-between py-3 text-xs">
                <div>
                  <p className="font-bold text-ink">{b.isCustom ? b.customTitle : b.serviceId?.title}</p>
                  <p className="text-slate-500">
                    Customer: {b.homeownerId?.name} • {b.serviceLocation?.address}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-extrabold text-pine-700">₹{b.totalAmount} Settled</p>
                  {b.paymentMethod && b.paymentMethod !== 'PENDING' && (
                    <span className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      {b.paymentMethod === 'ONLINE_QR' ? 'Online UPI QR' : 'Cash Collected'}
                    </span>
                  )}
                  {b.rating && (
                    <p className="text-amber-600">
                      ★ {b.rating}/5 {b.ratingQuarantined ? '(Quarantined)' : ''}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Cancelled Customer Bookings */}
      {cancelledJobs.length > 0 && (
        <section className="rounded-3xl border border-rose-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-extrabold text-rose-900">
            Cancelled Bookings ({cancelledJobs.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Cancelled by customers — live location tracking and dispatch stopped automatically.
          </p>
          <div className="mt-3 divide-y divide-[#F0EEE8]">
            {cancelledJobs.map((b) => (
              <div key={b._id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <div>
                  <p className="font-bold text-ink">
                    {b.bookingCode ? `${b.bookingCode} • ` : ''}
                    {b.isCustom ? b.customTitle : b.serviceId?.title || 'Service Booking'}
                  </p>
                  <p className="text-slate-500">
                    Customer: {b.homeownerId?.name} • {b.serviceLocation?.address}
                  </p>
                  {b.cancellationReason && (
                    <p className="mt-0.5 text-[11px] font-semibold text-rose-700">
                      Reason: {b.cancellationReason}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-rose-100 px-3 py-1 text-[11px] font-extrabold text-rose-800">
                  Cancelled
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* PAYMENT COLLECTION MODAL / MOBILE BOTTOM SHEET (Company QR + Cash Option) */}
      {paymentModalBooking && (
        <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/60 backdrop-blur-sm md:items-center md:p-4">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl md:rounded-3xl md:p-6">
            <div className="flex items-start justify-between border-b border-[#EFECE5] pb-3.5">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-pine-50 px-2.5 py-0.5 text-[11px] font-extrabold text-pine-700">
                  FixFlow Official Settlement
                </span>
                <h2 className="mt-1 text-lg font-black text-ink sm:text-xl">
                  Collect Payment — ₹{paymentModalBooking.totalAmount}
                </h2>
                <p className="text-xs text-slate-500">
                  Booking #{String(paymentModalBooking._id).slice(-8).toUpperCase()} •{' '}
                  {paymentModalBooking.homeownerId?.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModalBooking(null)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {/* Company UPI QR Option */}
              <div className="flex flex-col items-center justify-between rounded-2xl border-2 border-pine-500/30 bg-pine-50/50 p-4 text-center">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-pine-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                    <QrCode className="h-3 w-3" /> FixFlow HomeCare UPI QR
                  </span>
                  <p className="text-xs font-bold text-ink">
                    Customer scans with GPay / PhonePe / Paytm
                  </p>
                </div>

                <div className="my-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-black/5">
                  <QRCodeSVG
                    value={`upi://pay?pa=fixflow.homecare@upi&pn=FixFlow%20HomeCare&am=${paymentModalBooking.totalAmount}&cu=INR&tn=${paymentModalBooking._id}`}
                    size={164}
                    level="M"
                    includeMargin={true}
                  />
                </div>

                <div className="w-full space-y-2 text-xs">
                  <p className="font-mono text-[11px] font-semibold text-slate-600">
                    UPI: fixflow.homecare@upi • ₹{paymentModalBooking.totalAmount}
                  </p>
                  <button
                    type="button"
                    disabled={busyId === paymentModalBooking._id}
                    onClick={() => handleCollectPayment(paymentModalBooking, 'ONLINE_QR')}
                    className="w-full rounded-xl bg-pine-600 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-pine-700 disabled:opacity-60"
                  >
                    {busyId === paymentModalBooking._id
                      ? 'Confirming...'
                      : 'Confirm Online QR Payment Received'}
                  </button>
                </div>
              </div>

              {/* Cash Payment Option */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#DFDCD4] bg-[#FAF9F6] p-4">
                <div className="space-y-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900">
                    <Banknote className="h-3 w-3" /> Cash Payment
                  </span>
                  <h3 className="text-base font-extrabold text-ink">Pay via Cash at Doorstep</h3>
                  <p className="text-xs leading-relaxed text-slate-600">
                    If the homeowner paid <strong>₹{paymentModalBooking.totalAmount}</strong> in physical cash directly, click below to mark this booking Completed and issue a digital receipt to the customer&apos;s account.
                  </p>
                  <div className="rounded-xl border border-[#EAE7DF] bg-white p-3 text-xs space-y-1">
                    <div className="flex justify-between text-slate-600">
                      <span>Booking ID</span>
                      <span className="font-mono font-bold text-ink">
                        #{String(paymentModalBooking._id).slice(-8).toUpperCase()}
                      </span>
                    </div>
                    <div className="flex justify-between font-extrabold text-ink">
                      <span>Cash Due</span>
                      <span>₹{paymentModalBooking.totalAmount}</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busyId === paymentModalBooking._id}
                  onClick={() => handleCollectPayment(paymentModalBooking, 'CASH')}
                  className="mt-4 w-full rounded-xl bg-ink py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
                >
                  {busyId === paymentModalBooking._id
                    ? 'Confirming...'
                    : 'Client Paid via Cash — Confirm Collection'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
