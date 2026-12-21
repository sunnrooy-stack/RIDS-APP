'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { formatINR } from '@/lib/utils/format';

interface DriverRow {
  id: string;
  fullName: string;
  phone: string;
  vehicleCategory: string;
  vehicleModel: string;
  registrationNumber: string;
  workingCity: string;
  verificationStatus: string;
  isOnline: boolean;
  rating: number;
  completedRidesCount: number;
  subscriptionPlan: string;
  totalEarnings: number;
}

export default function DriversPage() {
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await adminFetch<{ drivers: DriverRow[] }>(
      `/admin/drivers${qs}`,
    );
    setDrivers(res.drivers);
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  async function verifyAction(id: string, status: string) {
    const reason =
      status === 'REJECTED' || status === 'PENDING'
        ? (window.prompt('Enter reason / missing documents note:') ?? '')
        : 'Approved by RIDS Admin';
    await adminFetch(`/admin/drivers/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    });
    load();
  }

  async function viewDriver(id: string) {
    const res = await adminFetch<Record<string, unknown>>(`/admin/drivers/${id}`);
    setDetail(res);
  }

  return (
    <AdminShell title="Driver Management">
      <div className="space-y-4">
        <div className="rids-card p-4 flex items-center justify-between gap-3">
          <input
            type="text"
            placeholder="Search driver by name, phone, plate, or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rids-input px-4 py-2 text-sm w-full max-w-md"
          />
          <span className="text-xs font-semibold text-rids-blue">
            {drivers.length} Captains
          </span>
        </div>

        <DataTable
          rows={drivers}
          columns={[
            {
              key: 'name',
              header: 'Captain',
              render: (d) => (
                <div>
                  <div className="font-bold text-rids-softWhite">{d.fullName}</div>
                  <div className="text-[11px] text-rids-softWhite/55">
                    {d.phone}
                  </div>
                </div>
              ),
            },
            {
              key: 'vehicle',
              header: 'Vehicle',
              render: (d) => (
                <div>
                  <div className="text-xs font-bold text-rids-blue">
                    {d.vehicleCategory}
                  </div>
                  <div className="text-[11px] text-rids-softWhite/55">
                    {d.vehicleModel} • {d.registrationNumber}
                  </div>
                </div>
              ),
            },
            { key: 'city', header: 'City', render: (d) => d.workingCity },
            {
              key: 'kyc',
              header: 'KYC Status',
              render: (d) => <StatusBadge status={d.verificationStatus} />,
            },
            {
              key: 'online',
              header: 'Presence',
              render: (d) => (
                <StatusBadge status={d.isOnline ? 'ONLINE' : 'OFFLINE'} />
              ),
            },
            {
              key: 'sub',
              header: 'Plan',
              render: (d) => (
                <span className="text-xs font-bold text-rids-softWhite">
                  {d.subscriptionPlan}
                </span>
              ),
            },
            {
              key: 'earnings',
              header: 'Earnings',
              render: (d) => (
                <span className="font-bold text-rids-blue">
                  {formatINR(d.totalEarnings)}
                </span>
              ),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (d) => (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => viewDriver(d.id)}
                    className="px-2.5 py-1 rounded-lg border border-rids-glassBorder text-[11px] text-rids-softWhite hover:border-rids-blue/50"
                  >
                    Details
                  </button>
                  {d.verificationStatus !== 'APPROVED' && (
                    <button
                      onClick={() => verifyAction(d.id, 'APPROVED')}
                      className="px-2.5 py-1 rounded-lg rids-btn-primary text-[11px]"
                    >
                      Approve
                    </button>
                  )}
                  <button
                    onClick={() => verifyAction(d.id, 'REJECTED')}
                    className="px-2.5 py-1 rounded-lg border border-rids-crimson/60 text-rids-crimson text-[11px] hover:bg-rids-crimson/15"
                  >
                    Reject/Suspend
                  </button>
                </div>
              ),
            },
          ]}
        />

        {detail && (
          <div className="rids-card p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-rids-blue">
                Driver Verification, Rides & Earnings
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
