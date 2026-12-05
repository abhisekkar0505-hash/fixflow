import React from 'react';
import { BookOpen, RotateCcw, LogIn, Sparkles, ShieldCheck, Users } from 'lucide-react';

const DEMO_ROLES = [
  { email: 'homeowner@fixflow.in', label: '🏠 Customer (Pro)' },
  { email: 'plumber@fixflow.in', label: '🔧 Plumber' },
  { email: 'electrician@fixflow.in', label: '⚡ Electrician' },
  { email: 'cleaning@fixflow.in', label: '✨ Cleaning' },
  { email: 'admin@fixflow.in', label: '🛡️ Manager' },
];

export default function TeacherDemoBar({
  currentUser,
  onQuickSwitch,
  onOpenBlueprint,
  onOpenAuth,
  onOpenRoleGate,
  onResetDemo,
  switchingEmail,
  resetting,
  socketConnected,
}) {
  return (
    <div className="sticky top-0 z-50 border-b border-[#E3E0D8] bg-[#131A22] text-white shadow-sm">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-pine-500 text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight text-white">FixFlow</span>
              <span className="hidden rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-pine-100 sm:inline-block">
                Jaipur Live Sandbox
              </span>
              <span
                title={socketConnected ? 'Real-Time Socket.io Connected' : 'Connecting real-time sync...'}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  socketConnected ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    socketConnected ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {socketConnected ? 'Live Sync' : 'Syncing'}
              </span>
            </div>
            <p className="hidden text-[10px] text-slate-400 lg:block">
              Teacher Demo Bar — Switch roles instantly without passwords
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {DEMO_ROLES.map((item) => {
            const active = currentUser?.email === item.email;
            const busy = switchingEmail === item.email;
            return (
              <button
                key={item.email}
                onClick={() => onQuickSwitch(item.email)}
                disabled={Boolean(switchingEmail) || resetting}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-pine-500 text-white shadow-sm ring-2 ring-pine-100/50'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                } disabled:opacity-60`}
              >
                {busy ? 'Switching...' : item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onOpenRoleGate}
            className="inline-flex items-center gap-1.5 rounded-full bg-pine-500/20 px-3 py-1.5 text-xs font-semibold text-pine-100 transition hover:bg-pine-500/30"
          >
            <Users className="h-3.5 w-3.5" />
            <span>User / Worker Gate</span>
          </button>

          <button
            onClick={onOpenAuth}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-100 transition hover:bg-white/15"
          >
            {currentUser ? <ShieldCheck className="h-3.5 w-3.5 text-pine-100" /> : <LogIn className="h-3.5 w-3.5" />}
            <span>{currentUser ? 'Account / Signup' : 'Sign In / Register'}</span>
          </button>

          <button
            onClick={onOpenBlueprint}
            className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/25"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>How It Works</span>
          </button>

          <button
            onClick={onResetDemo}
            disabled={resetting}
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30 disabled:opacity-60"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`} />
            <span>{resetting ? 'Resetting...' : 'Reset Demo'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
