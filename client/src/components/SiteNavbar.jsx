import React from 'react';
import { Home, Wrench, BookOpen, ShieldCheck, Briefcase } from 'lucide-react';

export default function SiteNavbar({
  currentPath,
  user,
  activeBookingsCount = 0,
  onNavigate,
}) {
  const navItems = [
    { path: '/', label: 'Home & Overview', icon: Home },
    { path: '/book', label: 'Book & Track Repairs', icon: Wrench, badge: activeBookingsCount },
    { path: '/how-it-works', label: 'How It Works & Rules', icon: BookOpen },
  ];

  if (user?.role === 'technician') {
    navItems.push({ path: '/worker', label: 'Worker Field App', icon: Briefcase });
  } else if (user?.role === 'admin') {
    navItems.push({ path: '/admin', label: 'Manager Console', icon: ShieldCheck });
  }

  return (
    <header className="border-b border-[#E5E2DA] bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <button
          onClick={() => onNavigate('/')}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-pine-600 text-sm font-black text-white shadow-sm">
            FF
          </span>
          <div>
            <span className="block text-base font-black tracking-tight text-ink">FixFlow</span>
            <span className="block text-[10px] font-semibold text-slate-500">
              Verified Jaipur Home Care
            </span>
          </div>
        </button>

        <nav className="flex flex-wrap items-center gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = currentPath === item.path;
            return (
              <button
                key={item.path}
                onClick={() => onNavigate(item.path)}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-ink text-white shadow-sm'
                    : 'text-slate-700 hover:bg-[#F3F1EB] hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                      active ? 'bg-pine-500 text-white' : 'bg-pine-100 text-pine-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          {user && (
            <div className="hidden items-center gap-2 rounded-full border border-[#E5E2DA] bg-[#FAF9F6] px-3 py-1.5 text-xs sm:flex">
              <span className="h-2 w-2 rounded-full bg-pine-600" />
              <span className="font-bold text-ink">{user.name}</span>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 border border-[#E6E3DC]">
                {user.role}
              </span>
            </div>
          )}
          <button
            onClick={() => onNavigate('/book')}
            className="rounded-full bg-pine-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-pine-700"
          >
            Book a Repair
          </button>
        </div>
      </div>
    </header>
  );
}
