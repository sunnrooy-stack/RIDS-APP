'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { MapPin, Navigation, RefreshCw, X } from 'lucide-react';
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
  lastLocationAt: string | null;
}

interface LiveTrip {
  id: string;
  bookingCode: string;
  status: string;
  vehicleCategory: string;
  customerName: string;
  driverName: string | null;
  registrationNumber: string | null;
  pickup: { address: string; lat: number; lng: number };
  drop: { address: string; lat: number; lng: number };
  durationMin: number;
  estimatedFare: number;
}

export default function LiveMonitoringPage() {
  const [drivers, setDrivers] = useState<LiveDriver[]>([]);
  const [trips, setTrips] = useState<LiveTrip[]>([]);
  const [vehicleFilter, setVehicleFilter] = useState('ALL');
  const [onlineFilter, setOnlineFilter] = useState('ALL');
  const [tripStatusFilter, setTripStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedDriver, setSelectedDriver] = useState<LiveDriver | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<LiveTrip | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  const loadData = useCallback(async () => {
    const qs = new URLSearchParams();
    if (vehicleFilter !== 'ALL') qs.set('vehicleCategory', vehicleFilter);
    if (onlineFilter !== 'ALL') qs.set('online', onlineFilter);
    if (tripStatusFilter !== 'ALL') qs.set('status', tripStatusFilter);
    if (search.trim()) qs.set('search', search.trim());

    const res = await adminFetch<{ drivers: LiveDriver[]; trips: LiveTrip[] }>(
      `/admin/live-monitoring?${qs.toString()}`,
    );
    setDrivers(res.drivers);
    setTrips(res.trips);
  }, [onlineFilter, search, tripStatusFilter, vehicleFilter]);

  useEffect(() => {
    loadData();
    const { accessToken } = getAdminSession();
    if (!accessToken) return;
    const socket = io(ADMIN_CONFIG.wsUrl, {
      auth: { token: accessToken },
      transports: ['websocket'],
    });
    socket.on('connect', () => setWsConnected(true));
    socket.on('disconnect', () => setWsConnected(false));
    socket.on('driver:nearby_update', () => loadData());
    socket.on('trip:status_updated', () => loadData());
    return () => {
      socket.disconnect();
    };
  }, [loadData]);

  return (
    <AdminShell title="Live Fleet & Ride Monitoring">
      <div className="space-y-4">
        <div className="rids-card p-4 flex flex-wrap items-center gap-3 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Search driver or booking ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rids-input px-3 py-2 text-xs w-60"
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
          <div className="flex items-center gap-3">
            <span
              className={`text-xs font-bold flex items-center gap-1.5 ${
                wsConnected ? 'text-rids-blue' : 'text-rids-crimson'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  wsConnected
                    ? 'bg-rids-blue shadow-[0_0_10px_#00C2FF] animate-pulse'
                    : 'bg-rids-crimson shadow-[0_0_10px_#E11D3A]'
                }`}
              />
              {wsConnected ? 'Socket.IO Live' : 'Polling Mode'}
            </span>
            <button
              onClick={loadData}
              className="p-2 rounded-xl border border-rids-glassBorder hover:border-rids-blue transition-colors"
            >
              <RefreshCw className="w-4 h-4 text-rids-softWhite" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Dark Futuristic Map Canvas */}
          <div className="rids-card p-5 lg:col-span-2 relative min-h-[460px] flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-bold text-rids-softWhite">
                Dark Telemetry Map ({drivers.length} Drivers • {trips.length}{' '}
                Trips)
              </h2>
              <div className="flex items-center gap-4 text-[11px] text-rids-softWhite/75">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rids-blue shadow-[0_0_8px_#00C2FF]" />
                  Pickup / Electric Route
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rids-crimson shadow-[0_0_8px_#E11D3A]" />
                  Drop Pin
                </span>
              </div>
            </div>

            <div className="flex-1 rounded-2xl bg-[#030508] border border-rids-blue/25 p-4 relative overflow-hidden">
              {/* Subtle Dark Map Grid + Electric Blue Route Vector Backdrop */}
              <svg
                aria-hidden="true"
                viewBox="0 0 800 320"
                className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
                preserveAspectRatio="none"
              >
                <defs>
                  <pattern
                    id="ridsDarkGrid"
                    width="40"
                    height="40"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 40 0 L 0 0 0 40"
                      fill="none"
                      stroke="rgba(0,194,255,0.16)"
                      strokeWidth="0.7"
                    />
                  </pattern>
                </defs>
                <rect width="800" height="320" fill="url(#ridsDarkGrid)" />
                <path
                  d="M 80 240 Q 260 110 420 175 T 710 85"
                  fill="none"
                  stroke="#00C2FF"
                  strokeWidth="2.5"
                  strokeDasharray="6 6"
                />
                <circle cx="80" cy="240" r="6" fill="#00C2FF" />
                <circle cx="710" cy="85" r="6" fill="#E11D3A" />
              </svg>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 relative z-10">
                {drivers.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => {
                      setSelectedDriver(d);
                      setSelectedTrip(null);
                    }}
                    className={`p-3.5 rounded-xl border text-left backdrop-blur-md transition-all ${
                      selectedDriver?.id === d.id
                        ? 'bg-rids-blue/15 border-rids-blue shadow-[0_0_20px_rgba(0,194,255,0.22)]'
                        : 'bg-rids-secondary/80 border-rids-glassBorder hover:border-rids-blue/40'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-rids-softWhite flex items-center gap-1.5">
                        <MapPin
                          className={`w-3.5 h-3.5 ${
                            d.isOnline
                              ? 'text-rids-blue'
                              : 'text-rids-softWhite/40'
                          }`}
                        />
                        {d.fullName}
                      </span>
                      <StatusBadge status={d.isOnline ? 'ONLINE' : 'OFFLINE'} />
                    </div>
                    <div className="text-[11px] text-rids-softWhite/65 mt-1">
                      {d.vehicleCategory} • {d.registrationNumber || 'No Plate'} •{' '}
                      {d.workingCity}
                    </div>
                    <div className="text-[10px] text-rids-blue mt-1">
                      {d.lat != null && d.lng != null
                        ? `GPS: ${d.lat.toFixed(4)}, ${d.lng.toFixed(4)}`
                        : 'GPS awaiting driver online ping'}
                    </div>
                  </button>
                ))}
                {trips.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setSelectedTrip(t);
                      setSelectedDriver(null);
                    }}
                    className={`p-3.5 rounded-xl border text-left backdrop-blur-md transition-all ${
                      selectedTrip?.id === t.id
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
                {drivers.length === 0 && trips.length === 0 && (
                  <div className="col-span-2 py-24 text-center text-sm text-rids-softWhite/50">
                    No active drivers or trips match the selected filters.
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Inspector Side Panel */}
          <div className="rids-card p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-rids-softWhite">
                Marker Inspector
              </h3>
              {(selectedDriver || selectedTrip) && (
                <button
                  onClick={() => {
                    setSelectedDriver(null);
                    setSelectedTrip(null);
                  }}
                  className="text-rids-softWhite/60 hover:text-rids-crimson"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {selectedDriver ? (
              <div className="space-y-3 text-xs">
                <div className="font-bold text-base text-rids-blue">
                  {selectedDriver.fullName}
                </div>
                <StatusBadge
                  status={selectedDriver.isOnline ? 'ONLINE' : 'OFFLINE'}
                />
                <div className="text-rids-softWhite/85">
                  Category: {selectedDriver.vehicleCategory}
                </div>
                <div className="text-rids-softWhite/85">
                  Vehicle: {selectedDriver.vehicleModel} (
                  {selectedDriver.registrationNumber})
                </div>
                <div className="text-rids-softWhite/85">
                  City: {selectedDriver.workingCity}
                </div>
                <div className="text-rids-softWhite/65">
                  Available:{' '}
                  {selectedDriver.isAvailable ? 'Yes (Ready)' : 'Busy / Offline'}
                </div>
                {selectedDriver.lat != null && selectedDriver.lng != null && (
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={`https://maps.google.com/?q=${selectedDriver.lat},${selectedDriver.lng}`}
                    className="inline-block mt-2 px-3.5 py-2 rids-btn-primary"
                  >
                    Open Pin in Google Maps
                  </a>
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
              </div>
            ) : (
              <p className="text-xs text-rids-softWhite/55">
                Select any driver or booking marker to inspect authorized GPS coordinates, electric blue route telemetry, vehicle details, and trip status.
              </p>
            )}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
