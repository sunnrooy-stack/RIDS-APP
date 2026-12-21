'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { downloadTextFile, formatDateTime, formatINR } from '@/lib/utils/format';

interface TripRow {
  id: string;
  bookingCode: string;
  customerName: string;
  driverName: string | null;
  vehicleCategory: string;
  pickupAddress: string;
  dropAddress: string;
  distanceKm: number;
  estimatedFare: number;
  finalFare: number;
  paymentMethod: string;
  status: string;
  assignmentType: string;
  createdAt: string;
}

export default function BookingsPage() {
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ status });
    if (search.trim()) qs.set('search', search.trim());
    const res = await adminFetch<{ trips: TripRow[] }>(
      `/admin/trips?${qs.toString()}`,
    );
    setTrips(res.trips);
  }, [search, status]);

  useEffect(() => {
    load();
  }, [load]);

  async function inspectTrip(id: string) {
    const res = await adminFetch<Record<string, unknown>>(`/admin/trips/${id}`);
    setDetail(res);
  }

  async function exportCsv() {
    const csv = await adminFetch<string>('/admin/reports/export?type=bookings');
    downloadTextFile('rids-bookings-report.csv', csv);
  }

  return (
    <AdminShell title="Booking Management">
      <div className="space-y-4">
        <div className="rids-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Search booking ID, customer, driver..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rids-input px-3 py-2 text-xs w-64"
            />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="rids-input px-3 py-2 text-xs"
            >
              <option value="ALL">All Booking Statuses</option>
              <option value="SEARCHING_FOR_DRIVER">Searching</option>
              <option value="DRIVER_ASSIGNED">Driver Assigned</option>
              <option value="DRIVER_ARRIVING">Driver Arriving</option>
              <option value="DRIVER_REACHED_PICKUP">Arrived</option>
              <option value="TRIP_STARTED">Started</option>
              <option value="TRIP_IN_PROGRESS">In Progress</option>
              <option value="TRIP_COMPLETED">Completed</option>
              <option value="TRIP_CANCELLED">Cancelled</option>
            </select>
          </div>
          <button
            onClick={exportCsv}
            className="flex items-center gap-2 px-3.5 py-2 rids-btn-primary text-xs"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>

        <DataTable
          rows={trips}
          onRowClick={(r) => inspectTrip(r.id)}
          columns={[
            {
              key: 'code',
              header: 'Booking ID',
              render: (t) => (
                <div>
                  <div className="font-bold text-rids-blue">{t.bookingCode}</div>
                  <div className="text-[10px] text-rids-softWhite/50">
                    {t.assignmentType}
                  </div>
                </div>
              ),
            },
            { key: 'cust', header: 'Customer', render: (t) => t.customerName },
            {
              key: 'drv',
              header: 'Driver',
              render: (t) => t.driverName ?? 'Unassigned',
            },
            {
              key: 'veh',
              header: 'Vehicle',
              render: (t) => t.vehicleCategory,
            },
            {
              key: 'route',
              header: 'Route',
              render: (t) => (
                <div className="max-w-xs truncate text-xs">
                  {t.pickupAddress} → {t.dropAddress}
                </div>
              ),
            },
            {
              key: 'fare',
              header: 'Fare',
              render: (t) => (
                <span className="font-bold text-rids-blue">
                  {formatINR(t.finalFare)}
                </span>
              ),
            },
            { key: 'pay', header: 'Method', render: (t) => t.paymentMethod },
            {
              key: 'status',
              header: 'Status',
              render: (t) => <StatusBadge status={t.status} />,
            },
            {
              key: 'date',
              header: 'Date',
              render: (t) => formatDateTime(t.createdAt),
            },
          ]}
        />

        {detail && (
          <div className="rids-card p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-rids-blue">
                Immutable Trip Record, Payments & Chat Audit
              </h3>
              <button
                onClick={() => setDetail(null)}
                className="text-xs text-rids-softWhite/60 hover:text-rids-crimson"
              >
                Close
              </button>
            </div>
            <pre className="text-xs text-rids-softWhite/85 bg-rids-secondary/90 p-4 rounded-xl overflow-auto max-h-80 border border-rids-glassBorder">
              {JSON.stringify(detail, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
