import React, { useState } from 'react';
import { Home, LayoutGrid, ClipboardList, Briefcase, Info, X, ChevronRight } from 'lucide-react';
import { DEPARTMENTS_CATALOG } from '../api/client';

export default function MobileBottomNav({
  currentPath,
  activeBookingsCount = 0,
  onNavigate,
}) {
  const [deptSheetOpen, setDeptSheetOpen] = useState(false);

  const isDept = currentPath.startsWith('/departments/');
  const isBookings = ['/bookings', '/book', '/history'].includes(currentPath);

  const tabs = [
    {
      key: 'home',
      label: 'Home',
      icon: Home,
      active: currentPath === '/',
      onClick: () => {
        setDeptSheetOpen(false);
        onNavigate('/');
      },
    },
    {
      key: 'departments',
      label: 'Departments',
      icon: LayoutGrid,
      active: isDept || deptSheetOpen,
      onClick: () => setDeptSheetOpen((prev) => !prev),
    },
    {
      key: 'bookings',
      label: 'Bookings',
      icon: ClipboardList,
      active: isBookings,
      badge: activeBookingsCount,
      onClick: () => {
        setDeptSheetOpen(false);
        onNavigate('/bookings');
      },
    },
    {
      key: 'worker',
      label: 'Worker',
      icon: Briefcase,
      active: currentPath === '/worker',
      onClick: () => {
        setDeptSheetOpen(false);
        onNavigate('/worker');
      },
    },
    {
      key: 'about',
      label: 'About',
      icon: Info,
      active: currentPath === '/about',
      onClick: () => {
        setDeptSheetOpen(false);
        onNavigate('/about');
      },
    },
  ];

  return (
    <>
      {deptSheetOpen && (
        <div className="fixed inset-0 z-[95] flex items-end bg-black/50 backdrop-blur-sm md:hidden">
          <div className="w-full rounded-t-3xl bg-white p-5 pb-24 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-[#EFECE5] pb-3">
              <div>
                <h3 className="text-base font-extrabold text-ink">Browse Departments</h3>
                <p className="text-[11px] text-slate-500">Pick a verified home service team</p>
              </div>
              <button
                type="button"
                onClick={() => setDeptSheetOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2">
              {DEPARTMENTS_CATALOG.map((d) => (
                <button
                  key={d.slug}
                  type="button"
                  onClick={() => {
                    setDeptSheetOpen(false);
                    onNavigate(d.path);
                  }}
                  className={`flex w-full items-center justify-between rounded-2xl border p-3 text-left text-xs transition ${
                    currentPath === d.path
                      ? 'border-pine-600 bg-pine-50 text-pine-900'
                      : 'border-[#E5E2DA] bg-[#FAF9F6] text-ink'
                  }`}
                >
                  <div>
                    <p className="font-extrabold">{d.name}</p>
                    <p className="text-[11px] text-slate-500">{d.tagline}</p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile Bottom Navigation"
        className="fixed bottom-0 left-0 right-0 z-[90] border-t border-[#E5E2DA] bg-white/95 px-2 py-1.5 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-5 gap-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                type="button"
                onClick={t.onClick}
                className={`relative flex flex-col items-center justify-center rounded-xl py-1.5 text-[10px] font-bold transition ${
                  t.active ? 'text-pine-700 bg-pine-50/70' : 'text-slate-500'
                }`}
              >
                <Icon className={`h-4 w-4 ${t.active ? 'text-pine-700' : 'text-slate-500'}`} />
                <span className="mt-0.5">{t.label}</span>
                {t.badge > 0 && (
                  <span className="absolute right-2.5 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-pine-600 px-1 text-[9px] font-extrabold text-white">
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
