'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Radio,
  Users,
  Car,
  FileCheck2,
  Bike,
  Navigation,
  IndianRupee,
  Crown,
  CreditCard,
  Wallet,
  TicketPercent,
  MapPin,
  LifeBuoy,
  ShieldAlert,
  BellRing,
  Scale,
  FileSpreadsheet,
  Settings,
  UserCog,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { AdminUserSession } from '@/types/admin';
import { hasPermission } from '@/lib/permissions/rbac';

interface NavItem {
  href: string;
  label: string;
  perm: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', perm: 'dashboard:read', icon: LayoutDashboard },
  { href: '/live-monitoring', label: 'Live Monitoring', perm: 'monitoring:read', icon: Radio },
  { href: '/customers', label: 'Customers', perm: 'customers:read', icon: Users },
  { href: '/drivers', label: 'Drivers', perm: 'drivers:read', icon: Car },
  { href: '/documents', label: 'Documents', perm: 'documents:read', icon: FileCheck2 },
  { href: '/vehicles', label: 'Vehicles', perm: 'vehicles:read', icon: Bike },
  { href: '/bookings', label: 'Bookings', perm: 'trips:read', icon: Navigation },
  { href: '/payments', label: 'Payments', perm: 'finance:read', icon: CreditCard },
  { href: '/payouts', label: 'Payouts', perm: 'payouts:read', icon: Wallet },
  { href: '/subscriptions', label: 'Subscriptions', perm: 'subscriptions:read', icon: Crown },
  { href: '/pricing', label: 'Fare Management', perm: 'pricing:read', icon: IndianRupee },
  { href: '/coupons', label: 'Coupons', perm: 'coupons:read', icon: TicketPercent },
  { href: '/cities', label: 'Cities & Areas', perm: 'cities:read', icon: MapPin },
  { href: '/support', label: 'Support', perm: 'support:read', icon: LifeBuoy },
  { href: '/safety', label: 'Safety', perm: 'safety:read', icon: ShieldAlert },
  { href: '/reports', label: 'Reports', perm: 'reports:read', icon: FileSpreadsheet },
  { href: '/compliance', label: 'Compliance', perm: 'compliance:read', icon: Scale },
  { href: '/notifications', label: 'Notifications', perm: 'notifications:write', icon: BellRing },
  { href: '/settings', label: 'Settings', perm: 'settings:read', icon: Settings },
  { href: '/admin-users', label: 'Admin & Security', perm: 'admins:manage', icon: UserCog },
];

export function RidsWingLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg
        width="34"
        height="34"
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_0_12px_rgba(0,194,255,0.65)]"
      >
        <path
          d="M4 13L21 20L17 25L7 20L4 13Z"
          fill="#00C2FF"
        />
        <path
          d="M8 23L20 27L17 31L10 28L8 23Z"
          fill="#38BDF8"
        />
        <path
          d="M44 13L27 20L31 25L41 20L44 13Z"
          fill="#00C2FF"
        />
        <path
          d="M40 23L28 27L31 31L38 28L40 23Z"
          fill="#38BDF8"
        />
        <path
          d="M24 14L29 22L24 37L19 22L24 14Z"
          fill="#FFE8EB"
        />
      </svg>
      {!compact && (
        <div className="leading-none">
          <div className="text-xl font-black italic tracking-wider text-white">
            RIDS
          </div>
          <div className="text-[9px] font-bold tracking-[0.22em] text-rids-softWhite/75 mt-0.5">
            ADMIN PANEL
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminSidebar({
  admin,
  collapsed,
  onToggle,
}: {
  admin: AdminUserSession | null;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const pathname = usePathname();
  const visibleItems = NAV_ITEMS.filter((item) =>
    hasPermission(admin, item.perm),
  );

  return (
    <aside
      className={`${
        collapsed ? 'w-20' : 'w-60'
      } bg-[#05080f]/85 backdrop-blur-2xl border-r border-rids-glassBorder flex flex-col transition-all duration-200 shrink-0 relative overflow-hidden`}
    >
      {/* Electric blue edge light streaks matching mockup */}
      <div className="pointer-events-none absolute top-14 -right-6 w-12 h-44 bg-rids-blue/30 blur-2xl rounded-full" />
      <div className="pointer-events-none absolute bottom-20 -right-8 w-16 h-52 bg-rids-blue/25 blur-2xl rounded-full" />

      <div className="h-[72px] px-4 flex items-center justify-between border-b border-rids-glassBorder/80 relative z-10">
        <RidsWingLogo compact={collapsed} />
        <button
          onClick={onToggle}
          aria-label="Toggle sidebar"
          className="p-1.5 rounded-lg border border-rids-glassBorder bg-white/[0.04] text-rids-softWhite/75 hover:text-rids-blue hover:border-rids-blue/50 transition-colors"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-1 relative z-10">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-200 ${
                active
                  ? 'bg-gradient-to-r from-[#00C2FF]/35 via-[#00C2FF]/15 to-[#00C2FF]/5 text-white border border-rids-blue/60 shadow-[0_0_24px_rgba(0,194,255,0.28)]'
                  : 'text-rids-softWhite/75 border border-transparent hover:text-white hover:bg-white/[0.06] hover:border-rids-glassBorder'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0 text-white" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Bottom RIDS Premium v2.0.0 Crimson Glass Badge */}
      {!collapsed && (
        <div className="p-3 relative z-10">
          <div className="rounded-2xl p-3.5 text-center bg-gradient-to-br from-[#080D14] via-[#1b0812] to-[#E11D3A]/45 border border-rids-crimson/55 shadow-[0_8px_28px_rgba(225,29,58,0.22)]">
            <div className="flex items-center justify-center mb-1">
              <Crown className="w-5 h-5 text-rids-crimson drop-shadow-[0_0_10px_rgba(225,29,58,0.75)]" />
            </div>
            <div className="text-xs font-extrabold text-white tracking-wide">
              RIDS Premium
            </div>
            <div className="text-[11px] font-semibold text-rids-softWhite/75 mt-0.5">
              v2.0.0
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
