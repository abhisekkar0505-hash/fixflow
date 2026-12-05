import React, { useState, useRef, useEffect } from 'react';
import {
  Home,
  Wrench,
  Briefcase,
  ShieldCheck,
  MapPin,
  ChevronDown,
  LayoutGrid,
  Info,
  ClipboardList,
  Search,
} from 'lucide-react';
import { DEPARTMENTS_CATALOG } from '../api/client';

export default function SiteNavbar({
  currentPath,
  user,
  userLocation = null,
  activeBookingsCount = 0,
  onNavigate,
  onOpenLocationModal,
}) {
  const [deptMenuOpen, setDeptMenuOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDeptMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const shortLocation = userLocation?.englishAddress
    ? userLocation.englishAddress.split(',').slice(0, 2).join(',').trim()
    : 'Share Location';

  const isDeptActive = currentPath.startsWith('/departments/');
  const isServicesActive = currentPath === '/services' || currentPath.startsWith('/book/');
  const isBookingsActive = ['/bookings', '/history'].includes(currentPath);
  const isWorkerActive = ['/worker-portal', '/worker'].includes(currentPath);

  return (
    <header className="relative z-40 border-b border-[#E5E2DA] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:py-3">
        {/* Left: Logo + English Location Pill */}
        <div className="flex min-w-0 shrink items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex shrink-0 items-center gap-2 text-left"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-pine-600 text-sm font-black text-white shadow-sm">
              FF
            </span>
            <div className="hidden xl:block">
              <span className="block text-base font-black tracking-tight text-ink">FixFlow</span>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-pine-700">
                Scope-Lock Care
              </span>
            </div>
          </button>

          {/* Clickable Location Pill (never displays raw coordinates or fake defaults) */}
          <button
            type="button"
            onClick={onOpenLocationModal}
            className="flex min-w-0 max-w-[165px] items-center gap-1.5 rounded-full border border-[#DFDCD4] bg-[#FAF9F6] px-2.5 py-1.5 text-left text-xs transition hover:border-pine-600 hover:bg-pine-50/40 xl:max-w-[220px] xl:px-3"
            title={userLocation?.englishAddress || 'Share your service location'}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0 text-pine-600" />
            <span className="truncate font-extrabold text-ink">{shortLocation}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          </button>
        </div>

        {/* Desktop & Tablet Horizontal Navigation */}
        <nav className="hidden shrink-0 items-center gap-1 md:flex">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition xl:px-3 ${
              currentPath === '/' ? 'bg-ink text-white shadow-sm' : 'text-slate-600 hover:bg-[#F3F1EB] hover:text-ink'
            }`}
          >
            <Home className="h-3.5 w-3.5" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/services')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition xl:px-3 ${
              isServicesActive ? 'bg-ink text-white shadow-sm' : 'text-slate-600 hover:bg-[#F3F1EB] hover:text-ink'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            <span>Services &amp; Workers</span>
          </button>

          {/* Departments Dropdown */}
          <div ref={dropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setDeptMenuOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition xl:px-3 ${
                isDeptActive || deptMenuOpen
                  ? 'bg-ink text-white shadow-sm'
                  : 'text-slate-600 hover:bg-[#F3F1EB] hover:text-ink'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Departments</span>
              <ChevronDown className="h-3 w-3" />
            </button>

            {deptMenuOpen && (
              <div className="absolute left-0 top-10 z-[100] w-64 rounded-2xl border border-[#E5E2DA] bg-white p-2 shadow-xl">
                {DEPARTMENTS_CATALOG.map((dept) => (
                  <button
                    key={dept.slug}
                    type="button"
                    onClick={() => {
                      setDeptMenuOpen(false);
                      onNavigate(dept.path);
                    }}
                    className={`flex w-full flex-col rounded-xl px-3 py-2 text-left transition ${
                      currentPath === dept.path
                        ? 'bg-pine-50 text-pine-900'
                        : 'hover:bg-[#FAF9F6] text-ink'
                    }`}
                  >
                    <span className="text-xs font-extrabold">{dept.name}</span>
                    <span className="text-[10px] text-slate-500">{dept.shortName} Department</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/bookings')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition ${
              isBookingsActive ? 'bg-ink text-white shadow-sm' : 'text-slate-600 hover:bg-[#F3F1EB] hover:text-ink'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            <span>My Bookings</span>
            {activeBookingsCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${
                  isBookingsActive ? 'bg-pine-500 text-white' : 'bg-pine-100 text-pine-700'
                }`}
              >
                {activeBookingsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/worker-portal')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition ${
              isWorkerActive ? 'bg-ink text-white shadow-sm' : 'text-slate-600 hover:bg-[#F3F1EB] hover:text-ink'
            }`}
          >
            <Briefcase className="h-3.5 w-3.5" />
            <span>Worker Portal</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/custom-problem')}
            className={`hidden items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition 2xl:inline-flex ${
              currentPath === '/custom-problem'
                ? 'bg-ink text-white shadow-sm'
                : 'text-slate-600 hover:bg-[#F3F1EB] hover:text-ink'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>Custom Issue</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/about')}
            className={`hidden items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition lg:inline-flex ${
              currentPath === '/about' ? 'bg-ink text-white shadow-sm' : 'text-slate-600 hover:bg-[#F3F1EB] hover:text-ink'
            }`}
          >
            <Info className="h-3.5 w-3.5" />
            <span>About</span>
          </button>

          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition ${
                currentPath === '/admin' ? 'bg-ink text-white shadow-sm' : 'text-slate-600 hover:bg-[#F3F1EB] hover:text-ink'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Manager</span>
            </button>
          )}
        </nav>

        {/* Right CTA Pill (Desktop) */}
        <div className="hidden shrink-0 items-center gap-2 xl:flex">
          <button
            type="button"
            onClick={() => onNavigate('/services')}
            className="whitespace-nowrap rounded-full bg-pine-600 px-3.5 py-1.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700"
          >
            Book a Worker
          </button>
        </div>
      </div>
    </header>
  );
}
