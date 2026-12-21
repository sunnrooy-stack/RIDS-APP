'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { formatDateTime, formatINR } from '@/lib/utils/format';

interface CustomerRow {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  accountStatus: string;
  suspensionReason: string | null;
  totalRides: number;
  totalSpending: number;
  rating: number;
  createdAt: string;
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);

  const load = useCallback(async () => {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    const res = await adminFetch<{ customers: CustomerRow[] }>(
      `/admin/users${qs}`,
    );
    setCustomers(res.customers);
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  async function inspectCustomer(id: string) {
    const res = await adminFetch<Record<string, unknown>>(`/admin/users/${id}`);
    setDetail(res);
  }

  async function toggleSuspend(row: CustomerRow) {
    if (row.accountStatus === 'SUSPENDED') {
      await adminFetch(`/admin/users/${row.id}/restore`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Restored by admin' }),
      });
    } else {
      const reason = window.prompt('Reason for suspension:') ?? 'Policy violation';
      await adminFetch(`/admin/users/${row.id}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
    }
    load();
  }

  async function sendNotice(id: string) {
    const title = window.prompt('Notification title:', 'RIDS Account Update');
    const body = window.prompt('Notification message:');
    if (!title || !body) return;
    await adminFetch(`/admin/users/${id}/notify`, {
      method: 'POST',
      body: JSON.stringify({ title, body }),
    });
    alert('Notification sent');
  }

  return (
    <AdminShell title="Customer Management">
      <div className="space-y-4">
        <div className="rids-card p-4 flex items-center justify-between gap-3">
          <input
            type="text"
            placeholder="Search customer by name, mobile, email, or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rids-input px-4 py-2 text-sm w-full max-w-md"
          />
          <span className="text-xs font-semibold text-rids-blue">
            {customers.length} customers
          </span>
        </div>

        <DataTable
          rows={customers}
          columns={[
            {
              key: 'name',
              header: 'Customer',
              render: (r) => (
                <div>
                  <div className="font-bold text-rids-softWhite">{r.fullName}</div>
                  <div className="text-[11px] text-rids-softWhite/50">
                    {r.id.slice(0, 8)}
                  </div>
                </div>
              ),
            },
            { key: 'phone', header: 'Mobile', render: (r) => r.phone },
            { key: 'email', header: 'Email', render: (r) => r.email ?? '-' },
            { key: 'rides', header: 'Total Rides', render: (r) => r.totalRides },
            {
              key: 'spent',
              header: 'Total Spending',
              render: (r) => (
                <span className="text-rids-blue font-bold">
                  {formatINR(r.totalSpending)}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (r) => <StatusBadge status={r.accountStatus} />,
            },
            {
              key: 'created',
              header: 'Joined',
              render: (r) => formatDateTime(r.createdAt),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (r) => (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => inspectCustomer(r.id)}
                    className="px-2.5 py-1 rounded-lg border border-rids-blue/50 text-rids-blue text-xs hover:bg-rids-blue/15"
                  >
                    View
                  </button>
                  <button
                    onClick={() => sendNotice(r.id)}
                    className="px-2.5 py-1 rounded-lg border border-rids-glassBorder text-rids-softWhite text-xs hover:border-rids-blue/50"
                  >
                    Notify
                  </button>
                  <button
                    onClick={() => toggleSuspend(r)}
                    className="px-2.5 py-1 rounded-lg border border-rids-crimson/60 text-rids-crimson text-xs hover:bg-rids-crimson/15"
                  >
                    {r.accountStatus === 'SUSPENDED' ? 'Restore' : 'Suspend'}
                  </button>
                </div>
              ),
            },
          ]}
        />

        {detail && (
          <div className="rids-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-rids-blue">
                Customer Profile & History
              </h3>
              <button
                onClick={() => setDetail(null)}
                className="text-xs text-rids-softWhite/60 hover:text-rids-crimson"
              >
                Close
              </button>
            </div>
            <pre className="text-xs text-rids-softWhite/85 bg-rids-secondary/90 p-4 rounded-xl overflow-auto max-h-72 border border-rids-glassBorder">
              {JSON.stringify(detail, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
