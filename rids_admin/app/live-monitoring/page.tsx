'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  AlertTriangle,
  Crosshair,
  MapPin,
  Minus,
  Navigation,
  Plus,
  RefreshCw,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { getAdminSession } from '@/lib/auth/session';
import { ADMIN_CONFIG } from '@/lib/config/env';
import { formatINR } from '@/lib/utils/format';

interface LiveDriver {
  id: string;
  fullName: string;
  vehicleCategory: string;
  vehicleModel: string;
  registrationNumber: string;
  workingCity: string;
  isOnline: boolean;
  isAvailable: boolean;
  lat: number | null;
  lng: number | null;
  heading?: number;
  accuracy?: number | null;
  speed?: number | null;
  locationRecordedAt?: string | null;
  lastLocationAt: string | null;
  locationAgeSec?: number | null;
  isLocationStale?: boolean;
  activeTripId?: string | null;
  activeBookingCode?: string | null;
}

interface LiveTrip {
  id: string;
  bookingCode: string;
  status: string;
  vehicleCategory: string;
  customerName: string;
  driverId?: string | null;
  driverName: string | null;
  registrationNumber: string | null;
  pickup: { address: string; lat: number; lng: number };
  drop: { address: string; lat: number; lng: number };
  durationMin: number;
  estimatedFare: number;
}

interface WsDriverUpdate {
  driverId: string;
  fullName?: string;
  vehicleCategory?: string;
  vehicleModel?: string | null;
  registrationNumber?: string | null;
  workingCity?: string | null;
  isOnline: boolean;
  isAvailable: boolean;
  lat: number | null;
  lng: number | null;
  heading?: number;
  accuracy?: number | null;
  speed?: number | null;
  activeTripId?: string | null;
  locationRecordedAt?: string | null;
  lastLocationAt: string | null;
}

interface GeoBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

function formatAge(ageSec: number | null | undefined): string {
  if (ageSec == null || !Number.isFinite(ageSec)) return 'Never';
  if (ageSec < 5) return 'Just now';
  if (ageSec < 60) return `${ageSec}s ago`;
  const mins = Math.floor(ageSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

function computeBounds(
  drivers: LiveDriver[],
  trips: LiveTrip[],
  focus?: { lat: number; lng: number } | null,
): GeoBounds {
  if (focus) {
    return {
      minLat: focus.lat - 0.03,
      maxLat: focus.lat + 0.03,
      minLng: focus.lng - 0.03,
      maxLng: focus.lng + 0.03,
    };
  }

  const pts: Array<{ lat: number; lng: number }> = [];
  for (const d of drivers) {
    if (d.lat != null && d.lng != null) pts.push({ lat: d.lat, lng: d.lng });
  }
  for (const t of trips) {
    pts.push({ lat: t.pickup.lat, lng: t.pickup.lng });
    pts.push({ lat: t.drop.lat, lng: t.drop.lng });
  }

  if (pts.length === 0) {
    // Default India viewport (Bengaluru center) when no live pings yet.
    return { minLat: 12.85, maxLat: 13.1, minLng: 77.45, maxLng: 77.75 };
  }

  const minLat = Math.min(...pts.map((p) => p.lat));
  const maxLat = Math.max(...pts.map((p) => p.lat));
  const minLng = Math.min(...pts.map((p) => p.lng));
  const maxLng = Math.max(...pts.map((p) => p.lng));

  const latSpan = Math.max(0.02, maxLat - minLat);
  const lngSpan = Math.max(0.02, maxLng - minLng);
  const latPad = latSpan * 0.2;
  const lngPad = lngSpan * 0.2;

  return {
    minLat: minLat - latPad,
    maxLat: maxLat + latPad,
    minLng: minLng - lngPad,
    maxLng: maxLng + lngPad,
  };
}

export default function LiveMonitoringPage() {
  const [drivers, setDrivers] = useState<LiveDriver[]>([]);
  const [trips, setTrips] = useState<LiveTrip[]>([]);
  const [staleThresholdSec, setStaleThresholdSec] = useState(90);
  const [vehicleFilter, setVehicleFilter] = useState('ALL');
  const [onlineFilter, setOnlineFilter] = useState('ALL');
  const [tripStatusFilter, setTripStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [focusLocked, setFocusLocked] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [wsConnected, setWsConnected] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const socketRef = useRef<Socket | null>(null);

  const selectedDriver = useMemo(
    () => drivers.find((d) => d.id === selectedDriverId) ?? null,
    [drivers, selectedDriverId],
  );
  const selectedTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) ?? null,
    [trips, selectedTripId],
  );

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (vehicleFilter !== 'ALL') qs.set('vehicleCategory', vehicleFilter);
      if (onlineFilter !== 'ALL') qs.set('online', onlineFilter);
      if (tripStatusFilter !== 'ALL') qs.set('status', tripStatusFilter);
      if (search.trim()) qs.set('search', search.trim());

      const res = await adminFetch<{
        drivers: LiveDriver[];
        trips: LiveTrip[];
        staleThresholdSec?: number;
      }>(`/admin/live-monitoring?${qs.toString()}`);

      setDrivers(res.drivers);
      setTrips(res.trips);
      if (res.staleThresholdSec) setStaleThresholdSec(res.staleThresholdSec);
      setLoadError(null);
      setLastSyncAt(new Date().toISOString());
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to fetch live telemetry',
      );
    }
  }, [onlineFilter, search, tripStatusFilter, vehicleFilter]);

  const applyDriverUpdate = useCallback(
    (payload: WsDriverUpdate) => {
      if (!payload?.driverId) return;
      setDrivers((prev) => {
        const idx = prev.findIndex((d) => d.id === payload.driverId);
        if (idx === -1) {
          // Only append new driver dynamically when not filtered out strictly.
          if (onlineFilter === 'false' && payload.isOnline) return prev;
          if (onlineFilter === 'true' && !payload.isOnline) return prev;
          if (
            vehicleFilter !== 'ALL' &&
            payload.vehicleCategory &&
            ((vehicleFilter === 'CAB' &&
              !['MINI_CAB', 'SEDAN', 'SUV'].includes(payload.vehicleCategory)) ||
              (vehicleFilter !== 'CAB' &&
                payload.vehicleCategory !== vehicleFilter))
          ) {
            return prev;
          }
          return [
            {
              id: payload.driverId,
              fullName: payload.fullName ?? 'RIDS Captain',
              vehicleCategory: payload.vehicleCategory ?? 'BIKE',
              vehicleModel: payload.vehicleModel ?? '—',
              registrationNumber: payload.registrationNumber ?? '—',
              workingCity: payload.workingCity ?? '—',
              isOnline: payload.isOnline,
              isAvailable: payload.isAvailable,
              lat: payload.lat,
              lng: payload.lng,
              heading: payload.heading ?? 0,
              accuracy: payload.accuracy ?? null,
              speed: payload.speed ?? null,
              locationRecordedAt: payload.locationRecordedAt ?? null,
              lastLocationAt: payload.lastLocationAt,
              activeTripId: payload.activeTripId ?? null,
            },
            ...prev,
          ];
        }

        const next = [...prev];
        next[idx] = {
          ...next[idx],
          fullName: payload.fullName ?? next[idx].fullName,
          vehicleCategory: payload.vehicleCategory ?? next[idx].vehicleCategory,
          vehicleModel: payload.vehicleModel ?? next[idx].vehicleModel,
          registrationNumber:
            payload.registrationNumber ?? next[idx].registrationNumber,
          workingCity: payload.workingCity ?? next[idx].workingCity,
          isOnline: payload.isOnline,
          isAvailable: payload.isAvailable,
          lat: payload.lat,
          lng: payload.lng,
          heading: payload.heading ?? next[idx].heading,
          accuracy: payload.accuracy ?? next[idx].accuracy,
          speed: payload.speed ?? next[idx].speed,
          locationRecordedAt:
            payload.locationRecordedAt ?? next[idx].locationRecordedAt,
          lastLocationAt: payload.lastLocationAt ?? next[idx].lastLocationAt,
          activeTripId:
            payload.activeTripId !== undefined
              ? payload.activeTripId
              : next[idx].activeTripId,
        };
        return next;
      });
      setLastSyncAt(new Date().toISOString());
    },
    [onlineFilter, vehicleFilter],
  );

  // Relative age ticker (updates every 5s without calling the API).
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);

  // Load REST snapshot whenever filters change.
  useEffect(() => {
    loadData();
  }, [loadData]);

  // Persistent authenticated Socket.IO connection for zero-flicker marker updates.
  useEffect(() => {
    const { accessToken } = getAdminSession();
    if (!accessToken) {
      setWsError('Admin session missing — live stream unavailable');
      return;
    }

    const socket = io(ADMIN_CONFIG.wsUrl, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 10000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setWsConnected(true);
      setWsError(null);
    });
    socket.on('disconnect', () => {
      setWsConnected(false);
    });
    socket.on('connect_error', (err) => {
      setWsConnected(false);
      setWsError(err?.message || 'Socket connection interrupted');
    });
    socket.on('admin:driver_location_updated', (payload: WsDriverUpdate) => {
      applyDriverUpdate(payload);
    });
    socket.on('driver:nearby_update', (payload: WsDriverUpdate) => {
      applyDriverUpdate(payload);
    });
    socket.on('trip:status_updated', () => {
      loadData();
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyDriverUpdate, loadData]);

  // Fallback polling only when WebSocket is disconnected.
  useEffect(() => {
    if (wsConnected) return;
    const poll = window.setInterval(() => {
      loadData();
    }, 15000);
    return () => window.clearInterval(poll);
  }, [wsConnected, loadData]);

  const enrichedDrivers = useMemo(() => {
    return drivers.map((d) => {
      const lastMs = d.lastLocationAt ? new Date(d.lastLocationAt).getTime() : NaN;
      const ageSec = Number.isFinite(lastMs)
        ? Math.max(0, Math.floor((nowMs - lastMs) / 1000))
        : null;
      const stale =
        d.isOnline &&
        (d.lat == null ||
          d.lng == null ||
          ageSec == null ||
          ageSec > staleThresholdSec);
      return { ...d, locationAgeSec: ageSec, isLocationStale: stale };
    });
  }, [drivers, nowMs, staleThresholdSec]);

  const onlineCount = enrichedDrivers.filter((d) => d.isOnline).length;
  const staleCount = enrichedDrivers.filter((d) => d.isLocationStale).length;

  const focusPoint = useMemo(() => {
    if (!focusLocked) return null;
    if (selectedDriver?.lat != null && selectedDriver?.lng != null) {
      return { lat: selectedDriver.lat, lng: selectedDriver.lng };
    }
    if (selectedTrip) {
      return {
        lat: (selectedTrip.pickup.lat + selectedTrip.drop.lat) / 2,
        lng: (selectedTrip.pickup.lng + selectedTrip.drop.lng) / 2,
      };
    }
    return null;
  }, [focusLocked, selectedDriver, selectedTrip]);

  const bounds = useMemo(
    () => computeBounds(enrichedDrivers, trips, focusPoint),
    [enrichedDrivers, trips, focusPoint],
  );

  const project = useCallback(
    (lat: number, lng: number) => {
      const width = 800;
      const height = 380;
      const rawX =
        ((lng - bounds.minLng) / Math.max(0.0001, bounds.maxLng - bounds.minLng)) *
        width;
      const rawY =
        (1 -
          (lat - bounds.minLat) /
            Math.max(0.0001, bounds.maxLat - bounds.minLat)) *
        height;
      const cx = width / 2;
      const cy = height / 2;
      return {
        x: Math.max(24, Math.min(width - 24, cx + (rawX - cx) * zoom)),
        y: Math.max(24, Math.min(height - 24, cy + (rawY - cy) * zoom)),
      };
    },
    [bounds, zoom],
  );

  const selectedEnrichedDriver =
    enrichedDrivers.find((d) => d.id === selectedDriverId) ?? null;

  return (
    <AdminShell title="Live Fleet & Ride Monitoring">
      <div className="space-y-4">
        {/* Status & Filter Toolbar */}
        <div className="rids-card p-4 flex flex-wrap items-center gap-3 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Search driver ID, name, or booking..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rids-input px-3 py-2 text-xs w-64 max-w-full"
            />
            <select
              value={vehicleFilter}
              onChange={(e) => setVehicleFilter(e.target.value)}
              className="rids-input px-3 py-2 text-xs"
            >
              <option value="ALL">All Vehicles</option>
              <option value="BIKE">Bike</option>
              <option value="AUTO">Auto</option>
              <option value="CAB">Cab (Mini/Sedan/SUV)</option>
            </select>
            <select
              value={onlineFilter}
              onChange={(e) => setOnlineFilter(e.target.value)}
              className="rids-input px-3 py-2 text-xs"
            >
              <option value="ALL">Online & Offline</option>
              <option value="true">Online Only</option>
              <option value="false">Offline Only</option>
            </select>
            <select
              value={tripStatusFilter}
              onChange={(e) => setTripStatusFilter(e.target.value)}
              className="rids-input px-3 py-2 text-xs"
            >
              <option value="ALL">All Trip Statuses</option>
              <option value="ACTIVE">Active Rides</option>
              <option value="SEARCHING_FOR_DRIVER">Searching</option>
              <option value="TRIP_COMPLETED">Completed</option>
              <option value="TRIP_CANCELLED">Cancelled</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {staleCount > 0 && (
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-rids-crimson/15 border border-rids-crimson/40 text-rids-crimson flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                {staleCount} Outdated GPS
              </span>
            )}
            <span
              className={`text-xs font-bold flex items-center gap-1.5 ${
                wsConnected ? 'text-rids-blue' : 'text-rids-crimson'
              }`}
            >
              {wsConnected ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              {wsConnected ? 'Live Stream Active' : 'Polling Fallback'}
            </span>
            <button
              onClick={loadData}
              title="Refresh snapshot"
              className="p-2 rounded-xl border border-rids-glassBorder hover:border-rids-blue transition-colors"
            >
              <RefreshCw className="w-4 h-4 text-rids-softWhite" />
            </button>
          </div>
        </div>

        {/* Disconnected / Error Banner */}
        {(loadError || (!wsConnected && wsError)) && (
          <div className="rounded-2xl border border-rids-crimson/45 bg-rids-crimson/10 px-4 py-3 text-xs text-rids-softWhite flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rids-crimson shrink-0" />
              <span>
                {loadError
                  ? `Telemetry API Error: ${loadError}`
                  : `WebSocket disconnected (${wsError}). Automatically retrying and polling every 15s.`}
              </span>
            </div>
            {lastSyncAt && (
              <span className="text-[11px] text-rids-softWhite/60">
                Last sync: {new Date(lastSyncAt).toLocaleTimeString()}
              </span>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Interactive Dark Fleet Telemetry Map */}
          <div className="rids-card p-5 lg:col-span-2 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-rids-softWhite">
                  Live Fleet Map ({onlineCount}/{enrichedDrivers.length} Online •{' '}
                  {trips.length} Trips)
                </h2>
                <p className="text-[11px] text-rids-softWhite/55">
                  Outdated threshold: &gt;{staleThresholdSec}s without GPS ping
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-rids-softWhite/75">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rids-blue shadow-[0_0_8px_#00C2FF]" />
                  Online / Pickup
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rids-crimson shadow-[0_0_8px_#E11D3A]" />
                  Drop / Outdated GPS
                </span>
              </div>
            </div>

            {/* Coordinate-Projected Interactive SVG Map */}
            <div className="relative h-[340px] sm:h-[380px] rounded-2xl bg-[#030508] border border-rids-blue/25 overflow-hidden">
              <svg
                viewBox="0 0 800 380"
                className="w-full h-full select-none"
                preserveAspectRatio="xMidYMid meet"
              >
                <defs>
                  <pattern
                    id="ridsFleetGrid"
                    width="40"
                    height="40"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 40 0 L 0 0 0 40"
                      fill="none"
                      stroke="rgba(0,194,255,0.14)"
                      strokeWidth="0.7"
                    />
                  </pattern>
                  <filter id="blueGlow">
                    <feGaussianBlur stdDeviation="3" result="coloredBlur" />
                    <feMerge>
                      <feMergeNode in="coloredBlur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                <rect width="800" height="380" fill="url(#ridsFleetGrid)" />

                {/* Active Trip Routes + Pickup/Drop Markers */}
                {trips.map((t) => {
                  const p = project(t.pickup.lat, t.pickup.lng);
                  const d = project(t.drop.lat, t.drop.lng);
                  const isSel = selectedTripId === t.id;
                  const midX = (p.x + d.x) / 2;
                  const midY = (p.y + d.y) / 2 - 18;
                  return (
                    <g
                      key={t.id}
                      onClick={() => {
                        setSelectedTripId(t.id);
                        setSelectedDriverId(null);
                      }}
                      className="cursor-pointer"
                    >
                      <path
                        d={`M ${p.x} ${p.y} Q ${midX} ${midY} ${d.x} ${d.y}`}
                        fill="none"
                        stroke="#00C2FF"
                        strokeWidth={isSel ? 3 : 1.8}
                        strokeOpacity={isSel ? 1 : 0.65}
                        strokeDasharray="6 5"
                      />
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={isSel ? 7 : 5}
                        fill="#00C2FF"
                        filter="url(#blueGlow)"
                      />
                      <circle
                        cx={d.x}
                        cy={d.y}
                        r={isSel ? 7 : 5}
                        fill="#E11D3A"
                      />
                    </g>
                  );
                })}

                {/* Live Driver Markers */}
                {enrichedDrivers
                  .filter((d) => d.lat != null && d.lng != null)
                  .map((d) => {
                    const pt = project(d.lat as number, d.lng as number);
                    const isSel = selectedDriverId === d.id;
                    const fill = d.isLocationStale
                      ? '#E11D3A'
                      : d.isOnline
                        ? '#00C2FF'
                        : '#6E7A8A';
                    return (
                      <g
                        key={d.id}
                        transform={`translate(${pt.x}, ${pt.y})`}
                        onClick={() => {
                          setSelectedDriverId(d.id);
                          setSelectedTripId(null);
                        }}
                        className="cursor-pointer"
                      >
                        {(d.isOnline || isSel) && (
                          <circle
                            r={isSel ? 19 : 13}
                            fill="none"
                            stroke={fill}
                            strokeWidth={isSel ? 2 : 1.2}
                            strokeOpacity={isSel ? 0.95 : 0.45}
                          />
                        )}
                        <circle
                          r={isSel ? 9 : 7}
                          fill={fill}
                          stroke="#030508"
                          strokeWidth="2"
                        />
                        <text
                          x="12"
                          y="4"
                          fill="#FFE8EB"
                          fontSize="10"
                          fontWeight="700"
                        >
                          {d.fullName.split(' ')[0]}
                        </text>
                      </g>
                    );
                  })}
              </svg>

              {/* Map Controls */}
              <div className="absolute right-3 bottom-3 flex flex-col gap-1.5">
                <button
                  onClick={() => setZoom((z) => Math.min(4, z + 0.4))}
                  className="p-2 rounded-lg bg-[#080D14]/90 border border-rids-blue/35 text-rids-softWhite hover:border-rids-blue"
                  title="Zoom in"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setZoom((z) => Math.max(0.6, z - 0.4))}
                  className="p-2 rounded-lg bg-[#080D14]/90 border border-rids-blue/35 text-rids-softWhite hover:border-rids-blue"
                  title="Zoom out"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    setZoom(1);
                    setFocusLocked(false);
                  }}
                  className="p-2 rounded-lg bg-[#080D14]/90 border border-rids-blue/35 text-rids-softWhite hover:border-rids-blue"
                  title="Reset view"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                </button>
              </div>

              {enrichedDrivers.every((d) => d.lat == null || d.lng == null) &&
                trips.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center">
                    <div className="rounded-xl bg-[#080D14]/85 border border-rids-glassBorder px-5 py-3 text-xs text-rids-softWhite/65">
                      Awaiting authorized online driver GPS pings or active trips.
                    </div>
                  </div>
                )}
            </div>

            {/* Marker Cards List */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[300px] overflow-y-auto pr-1">
              {enrichedDrivers.map((d) => (
                <button
                  key={d.id}
                  onClick={() => {
                    setSelectedDriverId(d.id);
                    setSelectedTripId(null);
                  }}
                  className={`p-3.5 rounded-xl border text-left backdrop-blur-md transition-all ${
                    selectedDriverId === d.id
                      ? 'bg-rids-blue/15 border-rids-blue shadow-[0_0_20px_rgba(0,194,255,0.22)]'
                      : d.isLocationStale
                        ? 'bg-rids-crimson/10 border-rids-crimson/45'
                        : 'bg-rids-secondary/80 border-rids-glassBorder hover:border-rids-blue/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-rids-softWhite flex items-center gap-1.5 truncate">
                      <MapPin
                        className={`w-3.5 h-3.5 shrink-0 ${
                          d.isLocationStale
                            ? 'text-rids-crimson'
                            : d.isOnline
                              ? 'text-rids-blue'
                              : 'text-rids-softWhite/40'
                        }`}
                      />
                      <span className="truncate">{d.fullName}</span>
                    </span>
                    <StatusBadge status={d.isOnline ? 'ONLINE' : 'OFFLINE'} />
                  </div>
                  <div className="text-[11px] text-rids-softWhite/65 mt-1 truncate">
                    ID: {d.id.slice(0, 8)} • {d.vehicleCategory} •{' '}
                    {d.registrationNumber || 'No Plate'}
                  </div>
                  <div className="flex items-center justify-between text-[10px] mt-1.5 gap-2">
                    <span
                      className={
                        d.isLocationStale ? 'text-rids-crimson font-bold' : 'text-rids-blue'
                      }
                    >
                      {d.lat != null && d.lng != null
                        ? `${d.lat.toFixed(4)}, ${d.lng.toFixed(4)}`
                        : 'GPS awaiting ping'}
                    </span>
                    <span
                      className={
                        d.isLocationStale
                          ? 'text-rids-crimson font-bold'
                          : 'text-rids-softWhite/55'
                      }
                    >
                      {d.isLocationStale ? 'OUTDATED · ' : ''}
                      {formatAge(d.locationAgeSec)}
                    </span>
                  </div>
                </button>
              ))}
              {trips.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    setSelectedTripId(t.id);
                    setSelectedDriverId(null);
                  }}
                  className={`p-3.5 rounded-xl border text-left backdrop-blur-md transition-all ${
                    selectedTripId === t.id
                      ? 'bg-rids-blue/15 border-rids-blue shadow-[0_0_20px_rgba(0,194,255,0.22)]'
                      : 'bg-rids-secondary/80 border-rids-glassBorder hover:border-rids-crimson/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-rids-blue flex items-center gap-1.5">
                      <Navigation className="w-3.5 h-3.5" />
                      {t.bookingCode}
                    </span>
                    <StatusBadge status={t.status} />
                  </div>
                  <div className="text-[11px] text-rids-softWhite/85 mt-1.5 flex items-center gap-1.5 truncate">
                    <span className="w-2 h-2 rounded-full bg-rids-blue shrink-0" />
                    <span className="truncate">{t.pickup.address}</span>
                  </div>
                  <div className="text-[11px] text-rids-softWhite/85 mt-1 flex items-center gap-1.5 truncate">
                    <span className="w-2 h-2 rounded-full bg-rids-crimson shrink-0" />
                    <span className="truncate">{t.drop.address}</span>
                  </div>
                  <div className="text-[10px] text-rids-softWhite/55 mt-1.5">
                    {t.vehicleCategory} • {formatINR(t.estimatedFare)} •{' '}
                    {t.durationMin} min
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Inspector Side Panel */}
          <div className="rids-card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-rids-softWhite">
                Marker Inspector
              </h3>
              {(selectedEnrichedDriver || selectedTrip) && (
                <button
                  onClick={() => {
                    setSelectedDriverId(null);
                    setSelectedTripId(null);
                    setFocusLocked(false);
                  }}
                  className="text-rids-softWhite/60 hover:text-rids-crimson"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {selectedEnrichedDriver ? (
              <div className="space-y-3 text-xs">
                <div className="font-bold text-base text-rids-blue">
                  {selectedEnrichedDriver.fullName}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    status={selectedEnrichedDriver.isOnline ? 'ONLINE' : 'OFFLINE'}
                  />
                  {selectedEnrichedDriver.isLocationStale && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rids-crimson/15 border border-rids-crimson/50 text-rids-crimson">
                      OUTDATED GPS
                    </span>
                  )}
                </div>
                <div className="text-rids-softWhite/70 font-mono text-[11px] break-all">
                  Driver ID: {selectedEnrichedDriver.id}
                </div>
                <div className="text-rids-softWhite/85">
                  Category: {selectedEnrichedDriver.vehicleCategory}
                </div>
                <div className="text-rids-softWhite/85">
                  Vehicle: {selectedEnrichedDriver.vehicleModel} (
                  {selectedEnrichedDriver.registrationNumber})
                </div>
                <div className="text-rids-softWhite/85">
                  City: {selectedEnrichedDriver.workingCity}
                </div>
                <div className="text-rids-softWhite/85">
                  Active Trip:{' '}
                  {selectedEnrichedDriver.activeBookingCode ??
                    selectedEnrichedDriver.activeTripId ??
                    'None'}
                </div>
                <div className="p-3 rounded-xl bg-rids-secondary/80 border border-rids-glassBorder space-y-1">
                  <div className="text-[11px] text-rids-softWhite/60 font-semibold">
                    Telemetry Snapshot
                  </div>
                  <div>
                    Coords:{' '}
                    {selectedEnrichedDriver.lat != null &&
                    selectedEnrichedDriver.lng != null
                      ? `${selectedEnrichedDriver.lat.toFixed(6)}, ${selectedEnrichedDriver.lng.toFixed(6)}`
                      : 'Unavailable'}
                  </div>
                  <div>
                    Accuracy:{' '}
                    {selectedEnrichedDriver.accuracy != null
                      ? `±${Math.round(selectedEnrichedDriver.accuracy)} m`
                      : '—'}
                  </div>
                  <div>
                    Speed:{' '}
                    {selectedEnrichedDriver.speed != null
                      ? `${(selectedEnrichedDriver.speed * 3.6).toFixed(1)} km/h`
                      : '—'}
                  </div>
                  <div>
                    Last Update:{' '}
                    <span
                      className={
                        selectedEnrichedDriver.isLocationStale
                          ? 'text-rids-crimson font-bold'
                          : 'text-rids-blue font-semibold'
                      }
                    >
                      {formatAge(selectedEnrichedDriver.locationAgeSec)}
                    </span>
                  </div>
                </div>
                {selectedEnrichedDriver.lat != null &&
                  selectedEnrichedDriver.lng != null && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        onClick={() => {
                          setFocusLocked((v) => !v);
                          setZoom((z) => (!focusLocked ? Math.max(z, 1.8) : 1));
                        }}
                        className="px-3 py-2 rounded-xl border border-rids-blue/50 text-rids-blue hover:bg-rids-blue/15 text-[11px] font-bold"
                      >
                        {focusLocked ? 'Unlock Focus' : 'Focus Driver'}
                      </button>
                      <a
                        target="_blank"
                        rel="noreferrer"
                        href={`https://maps.google.com/?q=${selectedEnrichedDriver.lat},${selectedEnrichedDriver.lng}`}
                        className="px-3.5 py-2 rids-btn-primary text-[11px]"
                      >
                        Open in Google Maps
                      </a>
                    </div>
                  )}
              </div>
            ) : selectedTrip ? (
              <div className="space-y-3 text-xs">
                <div className="font-bold text-base text-rids-blue">
                  {selectedTrip.bookingCode}
                </div>
                <StatusBadge status={selectedTrip.status} />
                <div>Passenger: {selectedTrip.customerName}</div>
                <div>
                  Driver: {selectedTrip.driverName ?? 'Searching / Unassigned'}
                </div>
                <div>Vehicle: {selectedTrip.vehicleCategory}</div>
                <div>Fare: {formatINR(selectedTrip.estimatedFare)}</div>
                <div className="p-2.5 rounded-xl bg-rids-secondary/80 border border-rids-blue/35">
                  <div className="text-rids-blue font-bold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rids-blue" />
                    Pickup
                  </div>
                  <div className="mt-0.5">{selectedTrip.pickup.address}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-rids-secondary/80 border border-rids-crimson/45">
                  <div className="text-rids-crimson font-bold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rids-crimson" />
                    Drop
                  </div>
                  <div className="mt-0.5">{selectedTrip.drop.address}</div>
                </div>
                <button
                  onClick={() => setFocusLocked((v) => !v)}
                  className="px-3 py-2 rounded-xl border border-rids-blue/50 text-rids-blue hover:bg-rids-blue/15 text-[11px] font-bold"
                >
                  {focusLocked ? 'Show All Fleet' : 'Focus Trip Route'}
                </button>
              </div>
            ) : (
              <p className="text-xs text-rids-softWhite/55 leading-relaxed">
                Select any online driver or active trip marker to inspect authorized GPS coordinates, accuracy, speed, staleness status, electric blue route telemetry, and vehicle details.
              </p>
            )}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
