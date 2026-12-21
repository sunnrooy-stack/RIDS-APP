'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Users,
  Car,
  Navigation,
  IndianRupee,
  RefreshCw,
  Calendar,
  MapPin,
  Bike,
  CreditCard,
  Crown,
  RotateCcw,
  AlertTriangle,
  ArrowRight,
  UserCheck,
} from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { KpiCard } from '@/components/widgets/KpiCard';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import {
  DashboardCharts,
  MiniLiveMapCard,
  RevenueOverviewCard,
  VehicleBreakdownCard,
} from '@/components/charts/DashboardCharts';
import { useAdminSession } from '@/hooks/useAdminSession';
import { adminFetch } from '@/lib/api/client';
import { formatDateTime, formatINR } from '@/lib/utils/format';
import type { DashboardResponse } from '@/types/admin';

export default function DashboardPage() {
  const { admin } = useAdminSession(false);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [range, setRange] = useState('30d');
  const [city, setCity] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [cities, setCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range, city });
      if (range === 'custom' && fromDate) qs.set('from', fromDate);
      if (range === 'custom' && toDate) qs.set('to', toDate);
      const res = await adminFetch<DashboardResponse>(
        `/admin/dashboard?${qs.toString()}`,
      );
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [city, fromDate, range, toDate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    adminFetch<{ cities: Array<{ city: string }> }>('/admin/cities')
      .then((r) => setCities(r.cities.map((c) => c.city)))
      .catch(() => {});
  }, []);

  const totalBookings = data
    ? data.kpis.totalBikeBookings +
      data.kpis.totalAutoBookings +
      data.kpis.totalCabBookings
    : 0;

  const onlinePct =
    data && data.kpis.totalDrivers > 0
      ? Math.round((data.kpis.onlineDrivers / data.kpis.totalDrivers) * 100)
      : 0;

  const adminName = admin?.fullName.split(' ')[0] || 'Admin';

  return (
    <AdminShell title="Executive Operations Dashboard">
      <div className="space-y-5">
        {/* Hero Welcome Banner + Luxury Dark Sedan Visual + Range/City Controls */}
        <div className="rids-card px-5 py-4 sm:px-6 sm:py-5 relative overflow-hidden">
          <div className="pointer-events-none absolute inset-y-0 left-1/3 right-1/4 flex items-center justify-center opacity-75">
            <Image
              src="/images/hero-sedan.jpg"
              alt="RIDS Luxury Electric Sedan"
              width={480}
              height={220}
              priority
              unoptimized
              className="object-contain mix-blend-lighten [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_78%)]"
            />
          </div>

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Welcome Back,{' '}
                <span className="text-rids-blue">{adminName}</span>
              </h2>
              <p className="text-xs sm:text-sm text-rids-softWhite/70 mt-0.5">
                Control your rides. Grow your business.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 bg-[#080D14]/85 backdrop-blur-xl border border-rids-glassBorder rounded-xl px-3 py-2">
                <Calendar className="w-3.5 h-3.5 text-rids-softWhite/75" />
                <select
                  aria-label="Date range"
                  value={range}
                  onChange={(e) => setRange(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-white outline-none cursor-pointer"
                >
                  <option value="today" className="bg-[#080D14]">Today</option>
                  <option value="yesterday" className="bg-[#080D14]">Yesterday</option>
                  <option value="7d" className="bg-[#080D14]">Last 7 Days</option>
                  <option value="30d" className="bg-[#080D14]">Last 30 Days</option>
                  <option value="90d" className="bg-[#080D14]">Last 90 Days</option>
                  <option value="custom" className="bg-[#080D14]">Custom Range</option>
                </select>
              </div>

              <div className="flex items-center gap-2 bg-[#080D14]/85 backdrop-blur-xl border border-rids-glassBorder rounded-xl px-3 py-2">
                <MapPin className="w-3.5 h-3.5 text-rids-blue" />
                <select
                  aria-label="City filter"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-white outline-none cursor-pointer"
                >
                  <option value="ALL" className="bg-[#080D14]">All Cities</option>
                  {cities.map((c) => (
                    <option key={c} value={c} className="bg-[#080D14]">
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={loadDashboard}
                className="p-2.5 rounded-xl bg-[#080D14]/85 border border-rids-glassBorder hover:border-rids-blue text-white transition-colors"
                title="Refresh live figures"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          </div>

          {range === 'custom' && (
            <div className="relative z-10 flex items-center gap-2 mt-3">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="rids-input px-2.5 py-1 text-xs"
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="rids-input px-2.5 py-1 text-xs"
              />
            </div>
          )}
        </div>

        {data && (
          <>
            {/* Row 1: 4 Hero Sparkline KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <Link href="/customers" className="block">
                <KpiCard
                  featured
                  variant="blue"
                  sparkline
                  title="Total Customers"
                  value={data.kpis.totalCustomers}
                  subtitle="Verified passengers"
                  accent="blue"
                  icon={<Users className="w-5 h-5" />}
                />
              </Link>
              <Link href="/drivers" className="block">
                <KpiCard
                  featured
                  variant="slate"
                  sparkline
                  title="Total Drivers"
                  value={data.kpis.totalDrivers}
                  subtitle={`${data.kpis.onlineDrivers} Online • ${data.kpis.pendingDriverApprovals} Pending`}
                  accent="crimson"
                  icon={<UserCheck className="w-5 h-5" />}
                />
              </Link>
              <Link href="/bookings" className="block">
                <KpiCard
                  featured
                  variant="blue"
                  sparkline
                  title="Total Bookings"
                  value={totalBookings}
                  subtitle={`${data.kpis.activeRides} Active • ${data.kpis.completedRides} Completed`}
                  accent="blue"
                  icon={<Car className="w-5 h-5" />}
                />
              </Link>
              <Link href="/payments" className="block">
                <KpiCard
                  featured
                  variant="crimson"
                  sparkline
                  title="Total Revenue"
                  value={formatINR(
                    data.kpis.platformRevenue + data.kpis.subscriptionRevenue,
                  )}
                  subtitle={`GBV: ${formatINR(data.kpis.grossBookingValue)}`}
                  accent="crimson"
                  icon={<IndianRupee className="w-5 h-5" />}
                />
              </Link>
            </div>

            {/* Row 2: Revenue Overview (6 cols) + Bookings by Vehicle (3 cols) + Live Ride Map (3 cols) */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <div className="xl:col-span-6">
                <RevenueOverviewCard
                  data={data}
                  range={range}
                  onRangeChange={setRange}
                />
              </div>
              <div className="xl:col-span-3">
                <VehicleBreakdownCard
                  data={data}
                  totalBookings={totalBookings}
                />
              </div>
              <div className="xl:col-span-3">
                <MiniLiveMapCard
                  activeDriversCount={data.kpis.onlineDrivers}
                  activeTripsCount={data.kpis.activeRides}
                />
              </div>
            </div>

            {/* Row 3: Recent Bookings + Recent Transactions + Driver Status */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Recent Bookings */}
              <div className="rids-card p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3.5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-rids-blue/15 border border-rids-blue/40 flex items-center justify-center text-rids-blue">
                      <Navigation className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-bold text-white">
                      Recent Bookings
                    </h3>
                  </div>
                  <Link
                    href="/bookings"
                    className="text-xs font-semibold text-rids-blue hover:underline flex items-center gap-1"
                  >
                    View All <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>

                <div className="space-y-2.5">
                  {data.latestBookings.length === 0 && (
                    <p className="text-xs text-rids-softWhite/50 py-6 text-center">
                      No live bookings yet.
                    </p>
                  )}
                  {data.latestBookings.slice(0, 3).map((b) => (
                    <div
                      key={b.id}
                      className="p-3 rounded-xl bg-white/[0.04] border border-rids-glassBorder flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-rids-secondary border border-rids-glassBorder flex items-center justify-center text-white shrink-0">
                          {b.vehicleCategory === 'BIKE' ? (
                            <Bike className="w-4 h-4 text-rids-blue" />
                          ) : (
                            <Car className="w-4 h-4 text-rids-softWhite" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {b.bookingCode}
                          </div>
                          <div className="text-[11px] text-rids-softWhite/60 truncate">
                            {b.vehicleCategory} • {formatINR(b.estimatedFare)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[10px] text-rids-softWhite/50 mb-1">
                          {formatDateTime(b.createdAt)}
                        </div>
                        <StatusBadge status={b.status} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Transactions */}
              <div className="rids-card p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3.5">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-rids-blue/15 border border-rids-blue/40 flex items-center justify-center text-rids-blue">
                      <CreditCard className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-bold text-white">
                      Recent Transactions
                    </h3>
                  </div>
                  <Link
                    href="/payments"
                    className="text-xs font-semibold text-rids-blue hover:underline flex items-center gap-1"
                  >
                    View All <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>

                <div className="space-y-2.5">
                  {data.recentTransactions.length === 0 && (
                    <p className="text-xs text-rids-softWhite/50 py-6 text-center">
                      No transactions yet.
                    </p>
                  )}
                  {data.recentTransactions.slice(0, 3).map((t) => {
                    const isRefund = t.status.includes('REFUND');
                    return (
                      <div
                        key={t.id}
                        className="p-3 rounded-xl bg-white/[0.04] border border-rids-glassBorder flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                              isRefund
                                ? 'bg-rids-crimson/20 border-rids-crimson/45 text-rids-crimson'
                                : 'bg-rids-blue/15 border-rids-blue/40 text-rids-blue'
                            }`}
                          >
                            {isRefund ? (
                              <RotateCcw className="w-4 h-4" />
                            ) : t.method === 'SUBSCRIPTION' ? (
                              <Crown className="w-4 h-4" />
                            ) : (
                              <CreditCard className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {t.method}
                            </div>
                            <div className="text-[11px] text-rids-softWhite/60">
                              {formatINR(t.amount)}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-[10px] text-rids-softWhite/50 mb-1">
                            {formatDateTime(t.createdAt)}
                          </div>
                          <StatusBadge status={t.status} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Driver Status Card with Ring Gauge & RIDS Captain Graphic */}
              <div className="rids-card p-5 relative overflow-hidden flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3 relative z-10">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-rids-blue/15 border border-rids-blue/40 flex items-center justify-center text-rids-blue">
                      <Users className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-bold text-white">
                      Driver Status
                    </h3>
                  </div>
                  <Link
                    href="/drivers"
                    className="text-xs font-semibold text-rids-blue hover:underline flex items-center gap-1"
                  >
                    View All <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>

                <div className="flex items-center gap-4 relative z-10 my-1">
                  {/* Circular Electric Blue Gauge */}
                  <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                    <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        stroke="rgba(255,232,235,0.12)"
                        strokeWidth="10"
                        fill="none"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="40"
                        stroke="#00C2FF"
                        strokeWidth="10"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={`${(onlinePct / 100) * 251.2} 251.2`}
                      />
                    </svg>
                    <span className="absolute text-lg font-black text-white">
                      {onlinePct}%
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="text-xs text-rids-softWhite/70">
                      Online Drivers
                    </div>
                    <div className="text-2xl font-black text-white">
                      {data.kpis.onlineDrivers}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs relative z-10 mt-2">
                  <span className="flex items-center gap-1.5 text-rids-softWhite/80">
                    <span className="w-2.5 h-2.5 rounded-full bg-rids-blue" />
                    Online {data.kpis.onlineDrivers}
                  </span>
                  <span className="flex items-center gap-1.5 text-rids-softWhite/80">
                    <span className="w-2.5 h-2.5 rounded-full bg-rids-softWhite" />
                    Offline {data.kpis.offlineDrivers}
                  </span>
                </div>

                <div className="pointer-events-none absolute -bottom-2 -right-3 w-36 h-36 opacity-90">
                  <Image
                    src="/images/rids-captain.jpg"
                    alt="RIDS Captain"
                    width={144}
                    height={144}
                    unoptimized
                    className="object-cover rounded-xl mix-blend-lighten [mask-image:radial-gradient(circle_at_center,black_45%,transparent_78%)]"
                  />
                </div>
              </div>
            </div>

            {/* Secondary Row: Platform Growth Chart + Crimson Operational Alerts */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2">
                <DashboardCharts data={data} />
              </div>

              <div className="rids-card-crimson p-5">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rids-crimson" />
                    <h3 className="text-sm font-bold text-white">
                      Crimson Operational Alerts
                    </h3>
                  </div>
                  <Link
                    href="/safety"
                    className="text-xs font-semibold text-rids-crimson hover:underline"
                  >
                    Safety Desk
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {data.recentAlerts.length === 0 && (
                    <p className="text-xs text-rids-softWhite/60">
                      No active alerts.
                    </p>
                  )}
                  {data.recentAlerts.map((a) => (
                    <div
                      key={a.id}
                      className="p-3 rounded-xl bg-rids-bg/75 border border-rids-crimson/35 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-rids-crimson">
                          {a.kind}
                        </div>
                        <div className="text-[11px] text-rids-softWhite/80 truncate">
                          {a.message || 'Alert logged'}
                        </div>
                      </div>
                      <StatusBadge status={a.status} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}
