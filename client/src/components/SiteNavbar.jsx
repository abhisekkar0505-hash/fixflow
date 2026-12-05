import React from 'react';
import { Home, Wrench, BookOpen, ShieldCheck, Briefcase } from 'lucide-react';

export default function SiteNavbar({
  currentPath,
  user,
  activeBookingsCount = 0,
  onNavigate,
}) {
  const CustomProblemIcon = ({ className }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="12" y1="18" x2="12" y2="12" />
      <line x1="9" y1="15" x2="15" y2="15" />
    </svg>
  );
  const HistoryNavIcon = ({ className }) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  );

  const navItems = [
    { path: '/', label: 'Home', icon: Home },
    { path: '/book', label: 'Book Repairs', icon: Wrench, badge: activeBookingsCount },
    { path: '/custom-problem', label: 'Custom Problem', icon: CustomProblemIcon },
    { path: '/history', label: 'My Booking History', icon: HistoryNavIcon },
    { path: '/how-it-works', label: 'Rules', icon: BookOpen },
  ];

  if (user?.role === 'technician') {
    navItems.push({ path: '/worker', label: 'Worker App', icon: Briefcase });
  } else if (user?.role === 'admin') {
    navItems.push({ path: '/admin', label: 'Manager', icon: ShieldCheck });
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
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition ${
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
