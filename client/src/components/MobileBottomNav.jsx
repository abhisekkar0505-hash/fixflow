import React from 'react';
import { Home, Search, ClipboardList, Briefcase, Info } from 'lucide-react';

export default function MobileBottomNav({
  currentPath,
  activeBookingsCount = 0,
  onNavigate,
}) {
  const isServices = currentPath === '/services' || currentPath.startsWith('/book/') || currentPath.startsWith('/departments/');
  const isBookings = ['/bookings', '/history'].includes(currentPath);
  const isWorker = ['/worker-portal', '/worker'].includes(currentPath);

  const tabs = [
    {
      key: 'home',
      label: 'Home',
      icon: Home,
      active: currentPath === '/',
      onClick: () => onNavigate('/'),
    },
    {
      key: 'services',
      label: 'Services',
      icon: Search,
      active: isServices,
      onClick: () => onNavigate('/services'),
    },
    {
      key: 'bookings',
      label: 'Bookings',
      icon: ClipboardList,
      active: isBookings,
      badge: activeBookingsCount,
      onClick: () => onNavigate('/bookings'),
    },
    {
      key: 'worker',
      label: 'Worker',
      icon: Briefcase,
      active: isWorker,
      onClick: () => onNavigate('/worker-portal'),
    },
    {
      key: 'about',
      label: 'About',
      icon: Info,
      active: currentPath === '/about',
      onClick: () => onNavigate('/about'),
    },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-[90] border-t border-[#E5E2DA] bg-white/95 px-2 py-1.5 backdrop-blur md:hidden">
      <div className="mx-auto flex max-w-md items-center justify-around">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={tab.onClick}
              className={`relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[10px] font-bold transition ${
                tab.active ? 'text-pine-700' : 'text-slate-500'
              }`}
            >
              <div className="relative">
                <Icon className={`h-5 w-5 ${tab.active ? 'stroke-[2.5]' : ''}`} />
                {tab.badge > 0 && (
                  <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-pine-600 px-1 text-[9px] font-black text-white">
                    {tab.badge}
                  </span>
                )}
              </div>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
