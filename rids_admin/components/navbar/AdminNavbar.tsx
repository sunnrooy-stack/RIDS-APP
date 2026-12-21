'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Bell, ChevronDown, LogOut, Search, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { adminFetch } from '@/lib/api/client';
import { clearAdminSession } from '@/lib/auth/session';
import type { AdminUserSession } from '@/types/admin';

const QUICK_ROUTES = [
  { label: 'Dashboard', href: '/dashboard' },
  { label: 'Live Monitoring', href: '/live-monitoring' },
  { label: 'Customers', href: '/customers' },
  { label: 'Drivers', href: '/drivers' },
  { label: 'Documents', href: '/documents' },
  { label: 'Vehicles', href: '/vehicles' },
  { label: 'Bookings', href: '/bookings' },
  { label: 'Payments & Finance', href: '/payments' },
  { label: 'Driver Payouts', href: '/payouts' },
  { label: 'Subscriptions', href: '/subscriptions' },
  { label: 'Fare Management', href: '/pricing' },
  { label: 'Coupons & Referrals', href: '/coupons' },
  { label: 'Cities & Areas', href: '/cities' },
  { label: 'Support Tickets', href: '/support' },
  { label: 'Safety & SOS', href: '/safety' },
  { label: 'Reports & Export', href: '/reports' },
  { label: 'Compliance', href: '/compliance' },
  { label: 'Settings', href: '/settings' },
  { label: 'Admin & Security', href: '/admin-users' },
];

export function AdminNavbar({
  admin,
  title,
}: {
  admin: AdminUserSession | null;
  title?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return QUICK_ROUTES.filter((r) =>
      r.label.toLowerCase().includes(q),
    ).slice(0, 5);
  }, [query]);

  async function handleLogout() {
    try {
      await adminFetch('/admin/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    clearAdminSession();
    router.replace('/login');
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (matches.length > 0) {
      router.push(matches[0].href);
      setQuery('');
    } else if (query.trim()) {
      router.push('/bookings');
      setQuery('');
    }
  }

  return (
    <header className="h-[72px] bg-[#05080f]/65 backdrop-blur-2xl border-b border-rids-glassBorder px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
      {/* Left Search Pill + Page Context */}
      <div className="flex items-center gap-4 flex-1 min-w-0">
        <form
          onSubmit={handleSearchSubmit}
          className="relative w-full max-w-sm"
        >
          <Search className="w-4 h-4 text-rids-softWhite/55 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search anything..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-white/[0.05] border border-rids-glassBorder rounded-full pl-10 pr-4 py-2 text-xs text-rids-softWhite placeholder:text-rids-softWhite/45 outline-none focus:border-rids-blue/60 focus:shadow-[0_0_16px_rgba(0,194,255,0.2)] transition-all"
          />
          {matches.length > 0 && (
            <div className="absolute left-0 right-0 mt-2 rounded-2xl bg-[#080D14]/95 backdrop-blur-2xl border border-rids-blue/35 shadow-2xl overflow-hidden z-40">
              {matches.map((m) => (
                <button
                  key={m.href}
                  type="button"
                  onClick={() => {
                    router.push(m.href);
                    setQuery('');
                  }}
                  className="w-full text-left px-4 py-2.5 text-xs text-rids-softWhite hover:bg-rids-blue/15 hover:text-rids-blue transition-colors block"
                >
                  Jump to {m.label}
                </button>
              ))}
            </div>
          )}
        </form>

        {title && (
          <span className="hidden xl:inline-block text-xs font-semibold text-rids-softWhite/55 truncate">
            • {title}
          </span>
        )}
      </div>

      {/* Right Notification Bell + Profile Dropdown */}
      <div className="flex items-center gap-3">
        <Link
          href="/safety"
          title="Safety & Operational Alerts"
          className="relative p-2.5 rounded-full bg-white/[0.05] border border-rids-glassBorder hover:border-rids-blue/50 transition-colors"
        >
          <Bell className="w-4 h-4 text-rids-softWhite" />
          <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-rids-crimson text-[10px] font-black text-white flex items-center justify-center shadow-[0_0_10px_#E11D3A]">
            !
          </span>
        </Link>

        {admin && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="flex items-center gap-2.5 bg-white/[0.05] hover:bg-white/[0.08] border border-rids-glassBorder hover:border-rids-blue/40 px-3 py-1.5 rounded-full transition-all"
            >
              <div className="w-8 h-8 rounded-full bg-gradient-to-br from-rids-blue to-[#005e8a] flex items-center justify-center text-[#030508] font-black text-xs shadow-[0_0_12px_rgba(0,194,255,0.4)]">
                <User className="w-4 h-4" />
              </div>
              <div className="hidden sm:block text-left pr-1">
                <div className="text-xs font-bold text-white leading-tight">
                  {admin.fullName.split(' ')[0] || 'Admin'}
                </div>
                <div className="text-[10px] text-rids-softWhite/60 leading-tight">
                  {admin.role.replaceAll('_', ' ')}
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-rids-softWhite/60 hidden sm:block" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-48 rounded-2xl bg-[#080D14]/95 backdrop-blur-2xl border border-rids-glassBorder shadow-2xl p-1.5 z-40">
                <Link
                  href="/admin-users"
                  onClick={() => setMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-xs text-rids-softWhite hover:bg-rids-blue/15 hover:text-rids-blue"
                >
                  Admin Security & 2FA
                </Link>
                <Link
                  href="/settings"
                  onClick={() => setMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-xs text-rids-softWhite hover:bg-rids-blue/15 hover:text-rids-blue"
                >
                  Platform Settings
                </Link>
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-rids-crimson hover:bg-rids-crimson/15 mt-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Logout
                </button>
              </div>
            )}
          </div>
        )}

        <button
          onClick={handleLogout}
          title="Logout"
          className="flex items-center gap-1.5 px-3 py-2 rounded-full border border-rids-crimson/45 bg-rids-crimson/10 text-xs font-bold text-rids-softWhite hover:bg-rids-crimson/25 transition-all"
        >
          <LogOut className="w-3.5 h-3.5 text-rids-crimson" />
          <span className="hidden md:inline">Logout</span>
        </button>
      </div>
    </header>
  );
}
