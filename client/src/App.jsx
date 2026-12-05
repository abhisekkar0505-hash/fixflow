import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react';
import {
  apiRequest,
  getStoredToken,
  setStoredToken,
  DEPARTMENTS_CATALOG,
  subscribeCrossTabSync,
  emitCrossTabSync,
} from './api/client';
import {
  loadSavedUserLocation,
  saveUserLocationToStorage,
  loadStoredBookings,
  saveStoredBookings,
} from './utils/locationUtils';
import TeacherDemoBar from './components/TeacherDemoBar';
import SiteNavbar from './components/SiteNavbar';
import MobileBottomNav from './components/MobileBottomNav';
import SwiggyLocationModal from './components/SwiggyLocationModal';
import LandingPage from './components/LandingPage';
import DepartmentPage from './components/DepartmentPage';
import AboutPage from './components/AboutPage';
import HowItWorksPage from './components/HowItWorksPage';
import BookingScopeModal from './components/BookingScopeModal';
import BlueprintModal from './components/BlueprintModal';
import AuthModal from './components/AuthModal';
import RoleWelcomeModal from './components/RoleWelcomeModal';
import WorkerDashboard from './components/WorkerDashboard';
import AdminDashboard from './components/AdminDashboard';
import CustomProblemPage from './components/CustomProblemPage';
import BookingHistoryPage from './components/BookingHistoryPage';
import ServicesPage from './pages/ServicesPage';
import BookWorkerPage from './pages/BookWorkerPage';
import MyBookingsPage from './pages/MyBookingsPage';

function DepartmentRouteWrapper(props) {
  const { slug } = useParams();
  return <DepartmentPage slug={slug} {...props} />;
}

export default function App() {
  const location = useLocation();
  const routerNavigate = useNavigate();
  const currentPath = location.pathname;

  const [bookingModalService, setBookingModalService] = useState(null);
  const [user, setUser] = useState(null);
  // Strictly null until user explicitly shares or enters an address
  const [userLocation, setUserLocation] = useState(() => loadSavedUserLocation());
  const [services, setServices] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [tradeRules, setTradeRules] = useState([]);
  const [extraWorkCatalog, setExtraWorkCatalog] = useState({});
  const [customPrefill, setCustomPrefill] = useState(null);
  // Lazy initializer avoids wiping persisted localStorage bookings on mount
  const [bookings, setBookings] = useState(() => loadStoredBookings());
  const [availableJobs, setAvailableJobs] = useState([]);
  const [assignedBookings, setAssignedBookings] = useState([]);
  const [adminOverview, setAdminOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [switchingEmail, setSwitchingEmail] = useState('');
  const [resetting, setResetting] = useState(false);
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [authDefaultMode, setAuthDefaultMode] = useState('login');
  const [authDefaultRole, setAuthDefaultRole] = useState('homeowner');
  // Never show blocking welcome/role/location popups on initial page entry
  const [roleGateOpen, setRoleGateOpen] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [toasts, setToasts] = useState([]);

  const socketRef = useRef(null);
  const userRef = useRef(null);
  userRef.current = user;
  const currentPathRef = useRef(currentPath);
  currentPathRef.current = currentPath;

  const navigate = useCallback(
    (toPath) => {
      if (toPath === '/book') {
        routerNavigate('/services');
      } else {
        routerNavigate(toPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [routerNavigate]
  );

  const notify = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4800);
  }, []);

  const handleUserLocationChanged = useCallback((nextLoc) => {
    setUserLocation(nextLoc);
    saveUserLocationToStorage(nextLoc);
  }, []);

  const loadServices = useCallback(async () => {
    const res = await apiRequest('/api/services');
    setServices(res.services || []);
    setWorkers(res.workers || []);
    setTradeRules(res.tradeRules || []);
    setExtraWorkCatalog(res.extraWorkCatalog || {});
  }, []);

  const refreshRoleData = useCallback(async (activeUser) => {
    const targetUser = activeUser || userRef.current;
    if (!targetUser) return;

    if (targetUser.role === 'homeowner') {
      const res = await apiRequest('/api/bookings');
      const nextBookings = Array.isArray(res.bookings) ? res.bookings : [];
      setBookings(nextBookings);
      saveStoredBookings(nextBookings);
    } else if (targetUser.role === 'technician') {
      const res = await apiRequest('/api/bookings');
      setAssignedBookings(res.assignedBookings || []);
      setAvailableJobs(res.availableJobs || []);
    } else if (targetUser.role === 'admin') {
      const res = await apiRequest('/api/admin/overview');
      setAdminOverview(res);
    }
  }, []);

  const applySession = useCallback(
    async ({ token, user: nextUser }, { routeForRole = false } = {}) => {
      setStoredToken(token);
      setUser(nextUser);
      userRef.current = nextUser;
      await refreshRoleData(nextUser);

      if (routeForRole) {
        if (nextUser.role === 'technician') navigate('/worker-portal');
        else if (nextUser.role === 'admin') navigate('/admin');
        else if (
          currentPathRef.current === '/worker-portal' ||
          currentPathRef.current === '/worker' ||
          currentPathRef.current === '/admin'
        ) {
          navigate('/bookings');
        }
      }
    },
    [refreshRoleData, navigate]
  );

  // Initial load: restore session cleanly with zero geolocation calls and zero startup popups
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        await loadServices();
        const existingToken = getStoredToken();
        if (existingToken) {
          try {
            const meRes = await apiRequest('/api/auth/me');
            if (!cancelled) {
              setUser(meRes.user);
              userRef.current = meRes.user;
              await refreshRoleData(meRes.user);
            }
            return;
          } catch {
            setStoredToken('');
          }
        }
        const demoRes = await apiRequest('/api/demo/quick-login', {
          method: 'POST',
          body: { email: 'homeowner@fixflow.in' },
        });
        if (!cancelled) {
          await applySession(demoRes);
        }
      } catch (err) {
        if (!cancelled) notify(err.message, 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, [applySession, loadServices, notify, refreshRoleData]);

  // Real-Time Socket.io Sync (with automatic Live Cloud Polling fallback on Netlify Serverless)
  useEffect(() => {
    if (!user?._id) return;
    const token = getStoredToken();
    let pollTimer = null;
    let stopped = false;

    const startCloudPolling = () => {
      if (pollTimer || stopped) return;
      setSocketConnected(true);
      pollTimer = setInterval(async () => {
        if (stopped || document.hidden) return;
        const cur = userRef.current;
        if (!cur) return;
        try {
          await refreshRoleData(cur);
          if (cur.role === 'technician' && !cur.isVerified) {
            const meRes = await apiRequest('/api/auth/me');
            if (meRes.user && meRes.user.isVerified && !cur.isVerified) {
              setUser(meRes.user);
              userRef.current = meRes.user;
              notify('Your KYC has been approved by the Manager! Live job alerts unlocked.');
            }
          }
        } catch {
          // ignore transient poll failures
        }
      }, 3000);
    };

    const socket = io({
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 2,
      timeout: 4000,
    });
    socketRef.current = socket;

    socket.on('user_location_update', (payload) => {
      if (!payload?.bookingId || !payload?.userLiveLocation) return;
      setBookings((prev) => {
        const next = prev.map((b) =>
          b._id === payload.bookingId ? { ...b, userLiveLocation: payload.userLiveLocation } : b
        );
        saveStoredBookings(next);
        return next;
      });
      setAssignedBookings((prev) =>
        prev.map((b) =>
          b._id === payload.bookingId ? { ...b, userLiveLocation: payload.userLiveLocation } : b
        )
      );
    });

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('connect_error', () => {
      socket.disconnect();
      startCloudPolling();
    });

    socket.on('booking_updated', (updatedBooking) => {
      const cur = userRef.current;
      if (!cur) return;
      if (cur.role === 'homeowner') {
        setBookings((prev) => {
          const exists = prev.some((b) => b._id === updatedBooking._id);
          const next = exists
            ? prev.map((b) => (b._id === updatedBooking._id ? updatedBooking : b))
            : [updatedBooking, ...prev];
          saveStoredBookings(next);
          return next;
        });
      } else if (cur.role === 'technician') {
        setAssignedBookings((prev) => {
          const exists = prev.some((b) => b._id === updatedBooking._id);
          if (exists) return prev.map((b) => (b._id === updatedBooking._id ? updatedBooking : b));
          return [updatedBooking, ...prev];
        });
      } else if (cur.role === 'admin') {
        refreshRoleData(cur);
      }
    });

    socket.on('new_job_alert', (job) => {
      if (userRef.current?.role === 'technician') {
        setAvailableJobs((prev) => {
          if (prev.some((j) => j._id === job._id)) return prev;
          return [job, ...prev];
        });
        notify(`New ${job.serviceId?.title || 'repair'} alert near ${job.serviceLocation?.address}!`);
      }
    });

    socket.on('job_claimed', ({ bookingId }) => {
      if (userRef.current?.role === 'technician') {
        setAvailableJobs((prev) => prev.filter((j) => j._id !== bookingId));
      }
    });

    socket.on('location_update', ({ bookingId, coordinates }) => {
      if (userRef.current?.role === 'homeowner') {
        setBookings((prev) =>
          prev.map((b) => {
            if (b._id !== bookingId || !b.technicianId) return b;
            return {
              ...b,
              technicianId: {
                ...b.technicianId,
                location: { type: 'Point', coordinates },
              },
            };
          })
        );
      }
    });

    socket.on('addon_requested', ({ pendingAddOn }) => {
      if (userRef.current?.role === 'homeowner' && pendingAddOn) {
        notify(`Worker requested spare part: ${pendingAddOn.name} (₹${pendingAddOn.price})`, 'warning');
      }
    });

    socket.on('dispute_raised', () => {
      if (userRef.current?.role === 'admin') {
        notify('New Secret Code / Scope Dispute escalated for photo audit!', 'warning');
        refreshRoleData(userRef.current);
      }
    });

    socket.on('admin_kyc_update', () => {
      if (userRef.current?.role === 'admin') {
        refreshRoleData(userRef.current);
      }
    });

    socket.on('user_updated', (updatedUser) => {
      if (userRef.current?._id === updatedUser._id) {
        setUser(updatedUser);
        userRef.current = updatedUser;
        refreshRoleData(updatedUser);
        if (updatedUser.isVerified) {
          notify('Your KYC has been approved by the Manager! Live job alerts unlocked.');
        }
      }
    });

    socket.on('demo_reset', async () => {
      try {
        const curEmail = userRef.current?.email || 'homeowner@fixflow.in';
        const fallbackEmail = [
          'homeowner@fixflow.in',
          'homeowner2@fixflow.in',
          'plumber@fixflow.in',
          'electrician@fixflow.in',
          'appliance@fixflow.in',
          'cleaning@fixflow.in',
          'carpenter@fixflow.in',
          'admin@fixflow.in',
        ].includes(curEmail)
          ? curEmail
          : 'homeowner@fixflow.in';
        const res = await apiRequest('/api/demo/quick-login', {
          method: 'POST',
          body: { email: fallbackEmail },
        });
        await applySession(res);
      } catch {
        // ignore
      }
    });

    return () => {
      stopped = true;
      if (pollTimer) clearInterval(pollTimer);
      socket.disconnect();
      setSocketConnected(false);
    };
  }, [user?._id, applySession, notify, refreshRoleData]);

  async function handleQuickSwitch(email, { stayOnPage = false } = {}) {
    setSwitchingEmail(email);
    try {
      const res = await apiRequest('/api/demo/quick-login', {
        method: 'POST',
        body: { email },
      });
      await applySession(res, { routeForRole: !stayOnPage });
      if (!stayOnPage && res.user.role === 'homeowner') {
        navigate('/bookings');
      }
      notify(`Switched view to ${res.user.name} (${res.user.role})`);
      return res.user;
    } catch (err) {
      notify(err.message, 'error');
      return null;
    } finally {
      setSwitchingEmail('');
    }
  }

  const ensureHomeownerSession = useCallback(async () => {
    if (userRef.current?.role === 'homeowner') return userRef.current;
    const res = await apiRequest('/api/demo/quick-login', {
      method: 'POST',
      body: { email: 'homeowner@fixflow.in' },
    });
    setStoredToken(res.token);
    setUser(res.user);
    userRef.current = res.user;
    return res.user;
  }, []);

  const handleBookingCreated = useCallback((newBooking) => {
    setBookings((prev) => {
      const filtered = prev.filter(
        (b) =>
          b._id !== newBooking._id &&
          (!newBooking.bookingCode || b.bookingCode !== newBooking.bookingCode)
      );
      const next = [newBooking, ...filtered];
      saveStoredBookings(next);
      return next;
    });
  }, []);

  const handleCancelBooking = useCallback(async (targetBooking, reason) => {
    const cleanReason = String(reason || 'Cancelled by customer').trim();
    let updatedFromServer = null;
    if (targetBooking?._id) {
      const res = await apiRequest(`/api/bookings/${targetBooking._id}/cancel`, {
        method: 'PATCH',
        body: { reason: cleanReason },
      });
      updatedFromServer = res.booking;
    }

    const cancelledAt = updatedFromServer?.cancelledAt || new Date().toISOString();
    setBookings((prev) => {
      const next = prev.map((b) => {
        const isMatch =
          (targetBooking._id && b._id === targetBooking._id) ||
          (targetBooking.bookingCode && b.bookingCode === targetBooking.bookingCode);
        if (!isMatch) return b;
        return updatedFromServer
          ? { ...b, ...updatedFromServer }
          : {
              ...b,
              status: 'CANCELLED',
              paymentStatus: 'REFUNDED',
              cancelledAt,
              cancellationReason: cleanReason,
              liveLocationConsent: false,
              locationSharingActive: false,
              otpPlainForOwner: null,
            };
      });
      saveStoredBookings(next);
      return next;
    });

    emitCrossTabSync('BOOKING_CANCELLED', {
      bookingId: targetBooking._id,
      bookingCode: targetBooking.bookingCode,
    });
  }, []);

  async function handleResetDemo() {
    setResetting(true);
    try {
      await apiRequest('/api/demo/reset', { method: 'POST' });
      const res = await apiRequest('/api/demo/quick-login', {
        method: 'POST',
        body: { email: user?.email || 'homeowner@fixflow.in' },
      }).catch(() =>
        apiRequest('/api/demo/quick-login', {
          method: 'POST',
          body: { email: 'homeowner@fixflow.in' },
        })
      );
      await loadServices();
      await applySession(res);
      notify('Demo catalog and sample accounts reset!');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setResetting(false);
    }
  }

  const activeBookingsCount =
    user?.role === 'homeowner'
      ? bookings.filter((b) =>
          ['REQUESTED', 'ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING', 'OTP_DISPUTE_HOLD'].includes(
            b.status
          )
        ).length
      : 0;

  const [browserGpsPermission, setBrowserGpsPermission] = useState('prompt');

  useEffect(() => {
    if (!navigator?.permissions?.query) return;
    let mounted = true;
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((res) => {
        if (!mounted) return;
        setBrowserGpsPermission(res.state);
        res.onchange = () => {
          if (mounted) setBrowserGpsPermission(res.state);
        };
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Cross-tab instant synchronization via localStorage 'storage' event + BroadcastChannel
  useEffect(() => {
    return subscribeCrossTabSync((event) => {
      if (event?.type === 'LOCATION_UPDATED' && event?.payload?.englishAddress) {
        setUserLocation(event.payload);
      }
      const cur = userRef.current;
      if (!cur) return;
      if (event?.type === 'LOCATION_UPDATED' && event?.payload?._id === cur._id) {
        setUser(event.payload);
        userRef.current = event.payload;
      }
      refreshRoleData(cur);
    });
  }, [refreshRoleData]);

  // Real browser watchPosition streaming ONLY when BOTH browser permission is granted AND assigned booking has explicit liveLocationConsent + locationSharingActive
  const activeLiveBookingIds =
    user?.role === 'homeowner' && browserGpsPermission === 'granted'
      ? bookings
          .filter(
            (b) =>
              b.locationSource === 'gps' &&
              b.locationSharingActive &&
              b.liveLocationConsent &&
              ['ASSIGNED', 'ARRIVED', 'IN_PROGRESS', 'ADDON_PENDING'].includes(b.status)
          )
          .map((b) => b._id)
          .join(',')
      : '';

  useEffect(() => {
    if (!activeLiveBookingIds || !navigator?.geolocation || browserGpsPermission !== 'granted') return;
    const ids = activeLiveBookingIds.split(',').filter(Boolean);
    if (ids.length === 0) return;

    let lastSentAt = 0;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSentAt < 10000) return;
        lastSentAt = now;
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        ids.forEach((id) => {
          apiRequest(`/api/bookings/${id}/live-location`, {
            method: 'PATCH',
            body: { lat, lng },
          }).catch(() => {});
        });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [activeLiveBookingIds, browserGpsPermission]);

  function handleBookAgain(booking) {
    if (booking.isCustom) {
      setCustomPrefill({
        tradeRole: booking.tradeRole,
        customTitle: booking.customTitle,
        customDescription: booking.customDescription,
        additionalInstructions: booking.additionalInstructions || '',
      });
      navigate('/custom-problem');
      return;
    }
    navigate('/services');
  }

  function renderMainRoutes() {
    if (loading || !user) {
      return (
        <div className="flex min-h-[60vh] items-center justify-center">
          <div className="rounded-3xl border border-[#E5E2DA] bg-white px-8 py-6 text-center shadow-sm">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-pine-100 border-t-pine-600" />
            <p className="mt-3 text-sm font-bold text-ink">Connecting to FixFlow Live Server...</p>
          </div>
        </div>
      );
    }

    const workerPortalNode =
      user.role !== 'technician' ? (
        <div className="mx-auto max-w-2xl px-4 py-12 text-center">
          <div className="rounded-3xl border border-[#E5E2DA] bg-white p-8 shadow-sm">
            <h2 className="text-xl font-extrabold text-ink">Worker Portal</h2>
            <p className="mt-2 text-sm text-slate-600">
              Switch to a specialist worker account to view assigned customer bookings, English addresses, Google Maps navigation links, Start OTP verification, and payment settlement.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => handleQuickSwitch('plumber@fixflow.in')}
                className="rounded-full bg-pine-600 px-5 py-2.5 text-xs font-extrabold text-white"
              >
                Open as Plumber
              </button>
              <button
                type="button"
                onClick={() => handleQuickSwitch('electrician@fixflow.in')}
                className="rounded-full bg-ink px-5 py-2.5 text-xs font-extrabold text-white"
              >
                Open as Electrician
              </button>
              <button
                type="button"
                onClick={() => handleQuickSwitch('appliance@fixflow.in')}
                className="rounded-full border border-[#DFDCD4] bg-[#FAF9F6] px-5 py-2.5 text-xs font-extrabold text-ink"
              >
                AC &amp; Appliance
              </button>
              <button
                type="button"
                onClick={() => handleQuickSwitch('cleaning@fixflow.in')}
                className="rounded-full border border-[#DFDCD4] bg-[#FAF9F6] px-5 py-2.5 text-xs font-extrabold text-ink"
              >
                Deep Cleaning
              </button>
            </div>
          </div>
        </div>
      ) : (
        <WorkerDashboard
          user={user}
          availableJobs={availableJobs}
          assignedBookings={assignedBookings}
          onUserUpdated={(u) => setUser(u)}
          onBookingsRefresh={() => refreshRoleData(user)}
          notify={notify}
        />
      );

    return (
      <Routes>
        <Route
          path="/"
          element={
            <LandingPage
              user={user}
              services={services}
              workers={workers}
              tradeRules={tradeRules}
              activeBookingsCount={activeBookingsCount}
              onNavigate={navigate}
            />
          }
        />
        <Route
          path="/services"
          element={
            <ServicesPage
              user={user}
              services={services}
              workers={workers}
              userLocation={userLocation}
            />
          }
        />
        <Route
          path="/book/:workerId"
          element={
            <BookWorkerPage
              user={user}
              services={services}
              workers={workers}
              extraWorkCatalog={extraWorkCatalog}
              userLocation={userLocation}
              onUserLocationChanged={handleUserLocationChanged}
              onBookingCreated={handleBookingCreated}
              onEnsureHomeowner={ensureHomeownerSession}
              notify={notify}
            />
          }
        />
        <Route path="/book" element={<Navigate to="/services" replace />} />
        <Route
          path="/bookings"
          element={
            <MyBookingsPage
              user={user}
              bookings={bookings}
              onSwitchToHomeowner={() => handleQuickSwitch('homeowner@fixflow.in')}
              onUserUpdated={(u) => setUser(u)}
              onBookingsRefresh={() => refreshRoleData(user)}
              onCancelBooking={handleCancelBooking}
              notify={notify}
            />
          }
        />
        <Route path="/worker-portal" element={workerPortalNode} />
        <Route path="/worker" element={workerPortalNode} />
        <Route
          path="/departments/:slug"
          element={
            <DepartmentRouteWrapper
              user={user}
              services={services}
              tradeRules={tradeRules}
              bookings={bookings}
              onSelectServiceToBook={(svc) => setBookingModalService(svc)}
              onOpenLocationModal={() => setLocationModalOpen(true)}
              onNavigate={navigate}
            />
          }
        />
        <Route
          path="/custom-problem"
          element={
            <div className="px-4 py-6">
              <CustomProblemPage
                user={user}
                extraWorkCatalog={extraWorkCatalog}
                initialPrefill={customPrefill}
                onBooked={async () => {
                  setCustomPrefill(null);
                  await refreshRoleData(user);
                }}
                onRequireHomeowner={() => handleQuickSwitch('homeowner@fixflow.in', { stayOnPage: true })}
                notify={notify}
                navigate={navigate}
              />
            </div>
          }
        />
        <Route
          path="/history"
          element={
            <div className="px-4 py-6">
              <BookingHistoryPage
                user={user}
                bookings={bookings}
                onRefresh={() => refreshRoleData(user)}
                onBookAgain={handleBookAgain}
                onOpenActiveTracker={() => navigate('/bookings')}
                notify={notify}
                navigate={navigate}
              />
            </div>
          }
        />
        <Route path="/how-it-works" element={<HowItWorksPage tradeRules={tradeRules} onNavigate={navigate} />} />
        <Route path="/about" element={<AboutPage onNavigate={navigate} />} />
        <Route
          path="/admin"
          element={
            user.role !== 'admin' ? (
              <div className="mx-auto max-w-2xl px-4 py-12 text-center">
                <div className="rounded-3xl border border-[#E5E2DA] bg-white p-8 shadow-sm">
                  <h2 className="text-xl font-extrabold text-ink">Manager Control Center</h2>
                  <p className="mt-2 text-sm text-slate-600">
                    Switch to the Admin Evaluator account to approve Worker KYC and audit Secret Code disputes.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleQuickSwitch('admin@fixflow.in')}
                    className="mt-5 rounded-full bg-ink px-6 py-2.5 text-xs font-extrabold text-white"
                  >
                    Switch to Admin Evaluator
                  </button>
                </div>
              </div>
            ) : (
              <AdminDashboard
                overview={adminOverview}
                onRefreshOverview={() => refreshRoleData(user)}
                notify={notify}
              />
            )
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F6F2] text-ink">
      <TeacherDemoBar
        currentUser={user}
        onQuickSwitch={(email) => {
          sessionStorage.setItem('fixflow_role_chosen', '1');
          setRoleGateOpen(false);
          handleQuickSwitch(email);
        }}
        onOpenBlueprint={() => setBlueprintOpen(true)}
        onOpenAuth={() => {
          setAuthDefaultMode('login');
          setAuthDefaultRole('homeowner');
          setAuthOpen(true);
        }}
        onOpenRoleGate={() => setRoleGateOpen(true)}
        onResetDemo={handleResetDemo}
        switchingEmail={switchingEmail}
        resetting={resetting}
        socketConnected={socketConnected}
      />

      <SiteNavbar
        currentPath={currentPath}
        user={user}
        userLocation={userLocation}
        activeBookingsCount={activeBookingsCount}
        onNavigate={navigate}
        onOpenLocationModal={() => setLocationModalOpen(true)}
      />

      {/* Toast Notifications */}
      <div className="pointer-events-none fixed bottom-20 right-4 z-[90] flex max-w-sm flex-col gap-2 md:bottom-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-lg ${
              t.type === 'error'
                ? 'border-rose-300 bg-rose-50 text-rose-900'
                : t.type === 'warning'
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : 'border-emerald-300 bg-white text-ink'
            }`}
          >
            {t.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            ) : t.type === 'warning' ? (
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-pine-600" />
            )}
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      <main className="flex-1 pb-16 md:pb-0">{renderMainRoutes()}</main>

      <footer className="border-t border-[#E5E2DA] bg-white py-6 pb-20 text-center text-xs text-slate-500 md:pb-6">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 lg:flex-row">
          <div className="space-y-1 text-left">
            <p className="font-extrabold text-ink">
              FixFlow HomeCare — Scope-Locked Services, Unique OTP Security &amp; Live GPS Matching
            </p>
            <p>
              Created by <span className="font-bold text-pine-700">Abhisek Kar</span>,{' '}
              <span className="font-bold text-pine-700">Arni Dubey</span> &amp;{' '}
              <span className="font-bold text-pine-700">Divyanshu Banga</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 font-bold text-slate-600">
            <button type="button" onClick={() => navigate('/services')} className="hover:text-pine-700">
              Services &amp; Workers
            </button>
            {DEPARTMENTS_CATALOG.map((d) => (
              <button
                key={d.slug}
                type="button"
                onClick={() => navigate(d.path)}
                className="hover:text-pine-700"
              >
                {d.shortName}
              </button>
            ))}
            <button type="button" onClick={() => navigate('/bookings')} className="hover:text-pine-700">
              My Bookings
            </button>
            <button type="button" onClick={() => navigate('/worker-portal')} className="hover:text-pine-700">
              Worker Portal
            </button>
            <button type="button" onClick={() => navigate('/about')} className="text-pine-700 underline hover:text-pine-900">
              About FixFlow
            </button>
          </div>
        </div>
      </footer>

      <MobileBottomNav
        currentPath={currentPath}
        activeBookingsCount={activeBookingsCount}
        onNavigate={navigate}
      />

      <SwiggyLocationModal
        open={locationModalOpen}
        user={user}
        userLocation={userLocation}
        onClose={() => setLocationModalOpen(false)}
        onUserUpdated={(u) => {
          setUser(u);
          userRef.current = u;
        }}
        onUserLocationChanged={handleUserLocationChanged}
        notify={notify}
      />

      <BookingScopeModal
        service={bookingModalService}
        extraWorkCatalog={extraWorkCatalog}
        user={user}
        onClose={() => setBookingModalService(null)}
        onBooked={async (createdBooking) => {
          if (createdBooking) handleBookingCreated(createdBooking);
          await refreshRoleData(user);
          navigate('/bookings');
        }}
        onRequireHomeowner={async () => {
          await handleQuickSwitch('homeowner@fixflow.in', { stayOnPage: true });
        }}
        notify={notify}
      />

      <RoleWelcomeModal
        open={!loading && roleGateOpen}
        onSelectCustomer={async (loc) => {
          sessionStorage.setItem('fixflow_role_chosen', '1');
          const res = await apiRequest('/api/demo/quick-login', {
            method: 'POST',
            body: { email: 'homeowner@fixflow.in' },
          });
          setStoredToken(res.token);
          await applySession({ token: res.token, user: res.user }, { routeForRole: true });
          if (loc?.addressLabel) {
            handleUserLocationChanged({
              englishAddress: loc.addressLabel,
              lat: Number.isFinite(Number(loc.lat)) ? Number(loc.lat) : null,
              lng: Number.isFinite(Number(loc.lng)) ? Number(loc.lng) : null,
              source: loc.lat ? 'gps' : 'manual',
            });
          }
          navigate('/services');
          setRoleGateOpen(false);
        }}
        onSelectWorker={async (workerEmail, loc) => {
          sessionStorage.setItem('fixflow_role_chosen', '1');
          const res = await apiRequest('/api/demo/quick-login', {
            method: 'POST',
            body: { email: workerEmail },
          });
          setStoredToken(res.token);
          let finalUser = res.user;
          if (loc?.lat && loc?.lng) {
            const locRes = await apiRequest('/api/auth/location', {
              method: 'PATCH',
              body: loc,
            });
            finalUser = locRes.user;
          }
          await applySession({ token: res.token, user: finalUser }, { routeForRole: true });
          navigate('/worker-portal');
          setRoleGateOpen(false);
          notify(`Entered as ${finalUser.name}`);
        }}
        onSelectManager={async () => {
          sessionStorage.setItem('fixflow_role_chosen', '1');
          setRoleGateOpen(false);
          await handleQuickSwitch('admin@fixflow.in');
        }}
        onOpenAuth={(preferredRole) => {
          sessionStorage.setItem('fixflow_role_chosen', '1');
          setAuthDefaultMode('register');
          setAuthDefaultRole(preferredRole || 'homeowner');
          setAuthOpen(true);
        }}
        onClose={() => {
          sessionStorage.setItem('fixflow_role_chosen', '1');
          setRoleGateOpen(false);
        }}
      />

      <BlueprintModal open={blueprintOpen} onClose={() => setBlueprintOpen(false)} />
      <AuthModal
        open={authOpen}
        defaultMode={authDefaultMode}
        defaultRole={authDefaultRole}
        onClose={() => setAuthOpen(false)}
        onAuthSuccess={async (res) => {
          sessionStorage.setItem('fixflow_role_chosen', '1');
          setRoleGateOpen(false);
          await applySession(res, { routeForRole: true });
          notify(`Signed in as ${res.user.name} (${res.user.role})`);
        }}
      />
    </div>
  );
}
