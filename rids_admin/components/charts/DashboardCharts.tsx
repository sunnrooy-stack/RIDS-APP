'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { BarChart3, Car, MapPin, Minus, Plus } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardResponse } from '@/types/admin';
import { formatINR } from '@/lib/utils/format';

const VEHICLE_COLORS = ['#00C2FF', '#E11D3A', '#FFE8EB', '#38BDF8', '#FB7185'];

const GLASS_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: 'rgba(8, 13, 20, 0.94)',
  borderColor: 'rgba(0, 194, 255, 0.45)',
  borderRadius: '14px',
  color: '#FFE8EB',
  backdropFilter: 'blur(20px)',
};

export function RevenueOverviewCard({
  data,
  range,
  onRangeChange,
}: {
  data: DashboardResponse;
  range: string;
  onRangeChange: (nextRange: string) => void;
}) {
  return (
    <div className="rids-card p-5 flex flex-col justify-between h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-rids-blue/15 border border-rids-blue/40 flex items-center justify-center text-rids-blue">
            <BarChart3 className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-bold text-white">Revenue Overview</h3>
        </div>
        <div className="flex items-center gap-1 bg-white/[0.04] border border-rids-glassBorder rounded-full p-1">
          {[
            { id: '7d', label: '7D' },
            { id: '30d', label: '30D' },
            { id: '90d', label: '90D' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onRangeChange(t.id)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                range === t.id
                  ? 'bg-rids-blue text-[#030508] shadow-[0_0_14px_rgba(0,194,255,0.45)]'
                  : 'text-rids-softWhite/70 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data.chartSeries}
            margin={{ top: 18, right: 12, left: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient id="revBlueGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00C2FF" stopOpacity={0.5} />
                <stop offset="95%" stopColor="#00C2FF" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="rgba(255,232,235,0.09)"
              vertical={false}
            />
            <XAxis
              dataKey="date"
              stroke="rgba(255,232,235,0.65)"
              tick={{ fill: '#FFE8EB', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              stroke="rgba(255,232,235,0.65)"
              tick={{ fill: '#FFE8EB', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => formatINR(Number(v))}
              width={64}
            />
            <Tooltip contentStyle={GLASS_TOOLTIP_STYLE} />
            <Area
              type="monotone"
              dataKey="revenue"
              stroke="#00C2FF"
              fill="url(#revBlueGrad)"
              strokeWidth={2.75}
              name="Revenue (₹)"
              dot={{
                r: 4.5,
                fill: '#FFFFFF',
                stroke: '#00C2FF',
                strokeWidth: 2.5,
              }}
              activeDot={{
                r: 6,
                fill: '#00C2FF',
                stroke: '#FFFFFF',
                strokeWidth: 2,
              }}
            >
              <LabelList
                dataKey="revenue"
                position="top"
                fill="#FFFFFF"
                fontSize={10}
              />
            </Area>
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function VehicleBreakdownCard({
  data,
  totalBookings,
}: {
  data: DashboardResponse;
  totalBookings: number;
}) {
  const sum = data.vehicleBreakdown.reduce((acc, v) => acc + v.value, 0) || 1;

  return (
    <div className="rids-card p-5 flex flex-col justify-between h-full relative overflow-hidden">
      <div className="flex items-center gap-2 mb-2 relative z-10">
        <div className="w-7 h-7 rounded-lg bg-rids-blue/15 border border-rids-blue/40 flex items-center justify-center text-rids-blue">
          <Car className="w-4 h-4" />
        </div>
        <h3 className="text-sm font-bold text-white">Bookings by Vehicle</h3>
      </div>

      <div className="flex items-center justify-between gap-2 relative z-10 my-1">
        <div className="w-36 h-36 relative shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={
                  totalBookings > 0
                    ? data.vehicleBreakdown
                    : [{ name: 'No Rides', value: 1 }]
                }
                dataKey="value"
                nameKey="name"
                innerRadius={42}
                outerRadius={60}
                paddingAngle={3}
                stroke="none"
              >
                {(totalBookings > 0
                  ? data.vehicleBreakdown
                  : [{ name: 'No Rides', value: 1 }]
                ).map((_, idx) => (
                  <Cell
                    key={idx}
                    fill={
                      totalBookings > 0
                        ? VEHICLE_COLORS[idx % VEHICLE_COLORS.length]
                        : 'rgba(255,232,235,0.12)'
                    }
                  />
                ))}
              </Pie>
              <Tooltip contentStyle={GLASS_TOOLTIP_STYLE} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-base font-black text-white">
              {totalBookings}
            </span>
            <span className="text-[10px] text-rids-softWhite/60">Total</span>
          </div>
        </div>

        <div className="flex-1 space-y-2.5 text-xs pr-1">
          {data.vehicleBreakdown.map((v, i) => {
            const pct = totalBookings > 0 ? Math.round((v.value / sum) * 100) : 0;
            return (
              <div
                key={v.name}
                className="flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        VEHICLE_COLORS[i % VEHICLE_COLORS.length],
                    }}
                  />
                  <span className="text-rids-softWhite/80">{v.name}</span>
                </div>
                <span className="font-bold text-white">{pct}%</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="relative h-16 -mb-3 mt-1 flex items-end justify-center overflow-hidden pointer-events-none">
        <Image
          src="/images/hero-sedan.jpg"
          alt="RIDS Luxury Sedan"
          width={240}
          height={96}
          unoptimized
          className="object-contain opacity-85 mix-blend-lighten [mask-image:radial-gradient(ellipse_at_center,black_55%,transparent_85%)]"
        />
      </div>
    </div>
  );
}

export function MiniLiveMapCard({
  activeDriversCount,
  activeTripsCount,
}: {
  activeDriversCount: number;
  activeTripsCount: number;
}) {
  const [zoom, setZoom] = React.useState(1);

  return (
    <div className="rids-card p-5 flex flex-col justify-between h-full">
      <div className="flex items-center justify-between mb-3">
        <Link
          href="/live-monitoring"
          className="flex items-center gap-2 group"
        >
          <div className="w-7 h-7 rounded-lg bg-rids-blue/15 border border-rids-blue/40 flex items-center justify-center text-rids-blue">
            <MapPin className="w-4 h-4" />
          </div>
          <h3 className="text-sm font-bold text-white group-hover:text-rids-blue transition-colors">
            Live Ride Map
          </h3>
        </Link>
        <Link
          href="/live-monitoring"
          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rids-crimson/20 border border-rids-crimson/55 text-[11px] font-bold text-white shadow-[0_0_12px_rgba(225,29,58,0.3)]"
        >
          <span className="w-2 h-2 rounded-full bg-rids-crimson animate-pulse" />
          Live
        </Link>
      </div>

      <div className="relative flex-1 min-h-[195px] rounded-2xl bg-[#030508] border border-rids-blue/25 overflow-hidden">
        <svg
          viewBox="0 0 320 210"
          style={{ transform: `scale(${zoom})` }}
          className="w-full h-full transition-transform duration-300"
          aria-label="Live RIDS Ride Map"
        >
          <defs>
            <pattern
              id="miniCityGrid"
              width="32"
              height="32"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 32 0 L 0 0 0 32"
                fill="none"
                stroke="rgba(0,194,255,0.12)"
                strokeWidth="0.7"
              />
            </pattern>
          </defs>
          <rect width="320" height="210" fill="url(#miniCityGrid)" />
          {/* Dark subtle city roads */}
          <path
            d="M0 40 L320 95 M0 155 L320 120 M75 0 L125 210 M220 0 L185 210"
            stroke="rgba(255,232,235,0.08)"
            strokeWidth="3"
          />
          {/* Electric Blue Route Polyline */}
          <path
            d="M 78 72 L 135 128 L 218 118 L 252 94"
            fill="none"
            stroke="#00C2FF"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Pickup Marker (#00C2FF) */}
          <circle cx="78" cy="72" r="14" fill="rgba(0,194,255,0.2)" />
          <circle cx="78" cy="72" r="7" fill="#00C2FF" stroke="#FFFFFF" strokeWidth="2" />
          {/* Drop Marker (#E11D3A) */}
          <circle cx="252" cy="94" r="14" fill="rgba(225,29,58,0.22)" />
          <circle cx="252" cy="94" r="7" fill="#E11D3A" stroke="#FFFFFF" strokeWidth="2" />
          {/* Top-down white vehicle markers */}
          <rect x="44" y="132" width="14" height="7" rx="3" fill="#FFE8EB" transform="rotate(-24 44 132)" />
          <rect x="138" y="160" width="14" height="7" rx="3" fill="#FFE8EB" transform="rotate(18 138 160)" />
          <rect x="216" y="156" width="14" height="7" rx="3" fill="#FFE8EB" transform="rotate(-18 216 156)" />
        </svg>

        <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#080D14]/85 backdrop-blur-md border border-rids-glassBorder text-[10px] font-semibold text-rids-softWhite/85">
          {activeDriversCount} Online • {activeTripsCount} Active
        </div>

        <div className="absolute bottom-2.5 right-2.5 flex flex-col gap-1">
          <button
            type="button"
            aria-label="Zoom in map"
            onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))))}
            className="w-7 h-7 rounded-lg bg-[#080D14]/90 border border-rids-glassBorder text-white flex items-center justify-center hover:border-rids-blue"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Zoom out map"
            onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}
            className="w-7 h-7 rounded-lg bg-[#080D14]/90 border border-rids-glassBorder text-white flex items-center justify-center hover:border-rids-blue"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function DashboardCharts({ data }: { data: DashboardResponse }) {
  return (
    <div className="rids-card p-5">
      <h3 className="text-sm font-bold text-white mb-1">
        Customer & Driver Growth vs Daily Bookings
      </h3>
      <p className="text-xs text-rids-softWhite/60 mb-4">
        New platform registrations and daily ride volume
      </p>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data.chartSeries}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="rgba(255,232,235,0.09)"
              vertical={false}
            />
            <XAxis dataKey="date" stroke="#FFE8EB" fontSize={11} />
            <YAxis stroke="#FFE8EB" fontSize={11} />
            <Tooltip contentStyle={GLASS_TOOLTIP_STYLE} />
            <Bar
              dataKey="bookings"
              fill="#00C2FF"
              name="Bookings"
              radius={[4, 4, 0, 0]}
            >
              <LabelList
                dataKey="bookings"
                position="top"
                fill="#FFFFFF"
                fontSize={10}
              />
            </Bar>
            <Bar
              dataKey="customers"
              fill="#FFE8EB"
              name="New Customers"
              radius={[4, 4, 0, 0]}
            />
            <Bar
              dataKey="drivers"
              fill="#E11D3A"
              name="New Drivers"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
