'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch, AdminApiError } from '@/lib/api/client';
import { formatDateTime, formatINR } from '@/lib/utils/format';

export default function PayoutsPage() {
  const [payouts, setPayouts] = useState<Array<Record<string, unknown>>>([]);
  const [driverId, setDriverId] = useState('');
  const [amount, setAmount] = useState(1000);
  const [payoutRef, setPayoutRef] = useState('');
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    const res = await adminFetch<{ payouts: Array<Record<string, unknown>> }>(
      '/admin/payouts',
    );
    setPayouts(res.payouts);
  }

  useEffect(() => {
    load();
  }, []);

  async function createPayout(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await adminFetch('/admin/payouts', {
        method: 'POST',
        body: JSON.stringify({ driverId, amount: Number(amount), payoutRef }),
      });
      setDriverId('');
      setPayoutRef('');
      load();
    } catch (e) {
      setErr(e instanceof AdminApiError ? e.message : 'Failed');
    }
  }

  async function approve(id: string) {
    setErr(null);
    try {
      await adminFetch(`/admin/payouts/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Finance settlement verified' }),
      });
      load();
    } catch (e) {
      setErr(e instanceof AdminApiError ? e.message : 'Approval blocked');
    }
  }

  return (
    <AdminShell title="Driver Payout Management">
      <div className="space-y-6">
        {err && (
          <div className="p-3.5 rids-card-crimson text-xs text-rids-softWhite">
            {err}
          </div>
        )}

        <form
          onSubmit={createPayout}
          className="rids-card p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Driver ID
            </label>
            <input
              required
              placeholder="drv-..."
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Amount (₹) (≥ ₹10,000 dual approval)
            </label>
            <input
              type="number"
              required
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              UPI / Bank Ref
            </label>
            <input
              required
              placeholder="UPI-UTR-12345"
              value={payoutRef}
              onChange={(e) => setPayoutRef(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <button
            type="submit"
            className="py-2.5 rids-btn-primary text-xs"
          >
            Create Payout Batch
          </button>
        </form>

        <DataTable
          rows={payouts}
          columns={[
            {
              key: 'drv',
              header: 'Driver',
              render: (p) => `${String(p.driverName)} (${String(p.driverPhone)})`,
            },
            {
              key: 'amt',
              header: 'Amount',
              render: (p) => (
                <span className="font-bold text-rids-blue">
                  {formatINR(Number(p.amount))}
                </span>
              ),
            },
            { key: 'ref', header: 'Payout Ref', render: (p) => String(p.payoutRef) },
            {
              key: 'dual',
              header: 'Policy',
              render: (p) =>
                p.dualApprovalRequired ? 'Dual Approval' : 'Single Approval',
            },
            {
              key: 'status',
              header: 'Status',
              render: (p) => <StatusBadge status={String(p.status)} />,
            },
            {
              key: 'dt',
              header: 'Created',
              render: (p) => formatDateTime(String(p.createdAt)),
            },
            {
              key: 'act',
              header: 'Action',
              render: (p) =>
                p.status !== 'COMPLETED' ? (
                  <button
                    onClick={() => approve(String(p.id))}
                    className="px-3 py-1 rids-btn-primary text-xs"
                  >
                    Approve Payout
                  </button>
                ) : (
                  <span className="text-xs text-rids-softWhite/50">Settled</span>
                ),
            },
          ]}
        />
      </div>
    </AdminShell>
  );
}
