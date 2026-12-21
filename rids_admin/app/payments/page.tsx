'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { KpiCard } from '@/components/widgets/KpiCard';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch, AdminApiError } from '@/lib/api/client';
import { formatDateTime, formatINR } from '@/lib/utils/format';

export default function PaymentsPage() {
  const [data, setData] = useState<{
    revenue: Record<string, number>;
    payments: Array<Record<string, unknown>>;
  } | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await adminFetch<{
      revenue: Record<string, number>;
      payments: Array<Record<string, unknown>>;
    }>('/admin/payments');
    setData(res);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function refund(id: string) {
    setErrMsg(null);
    const reason = window.prompt('Refund reason:') ?? 'Customer refund approved';
    try {
      await adminFetch(`/admin/payments/${id}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      load();
    } catch (e) {
      setErrMsg(e instanceof AdminApiError ? e.message : 'Refund failed');
    }
  }

  return (
    <AdminShell title="Finance, Payments & Refunds">
      <div className="space-y-6">
        {errMsg && (
          <div className="p-3.5 rids-card-crimson text-xs text-rids-softWhite">
            {errMsg}
          </div>
        )}
        {data && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              title="Gross Captured Payments"
              value={formatINR(data.revenue.grossCapturedPayments)}
            />
            <KpiCard
              title="Platform Commission Revenue"
              value={formatINR(data.revenue.platformCommissionRevenue)}
              accent="blue"
            />
            <KpiCard
              title="Subscription Revenue"
              value={formatINR(data.revenue.subscriptionRevenue)}
              accent="blue"
            />
            <KpiCard
              title="Total Refunds"
              value={formatINR(data.revenue.totalRefunds)}
              accent="crimson"
            />
          </div>
        )}

        <DataTable
          rows={data?.payments ?? []}
          columns={[
            {
              key: 'bk',
              header: 'Booking',
              render: (p) => String(p.bookingCode ?? '-'),
            },
            {
              key: 'cust',
              header: 'Customer',
              render: (p) => String(p.customerName),
            },
            {
              key: 'drv',
              header: 'Driver',
              render: (p) => String(p.driverName),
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
            { key: 'method', header: 'Method', render: (p) => String(p.method) },
            {
              key: 'ref',
              header: 'Gateway Ref',
              render: (p) =>
                String(p.providerPaymentId ?? p.receiptNumber ?? '-'),
            },
            {
              key: 'status',
              header: 'Status',
              render: (p) => <StatusBadge status={String(p.status)} />,
            },
            {
              key: 'date',
              header: 'Date',
              render: (p) => formatDateTime(p.createdAt as string),
            },
            {
              key: 'act',
              header: 'Actions',
              render: (p) =>
                p.status === 'CAPTURED' || p.status === 'REFUND_PENDING' ? (
                  <button
                    onClick={() => refund(String(p.id))}
                    className="px-2.5 py-1 rounded-lg border border-rids-crimson/60 text-rids-crimson text-xs hover:bg-rids-crimson/15"
                  >
                    Process Refund
                  </button>
                ) : (
                  <span className="text-xs text-rids-softWhite/35">-</span>
                ),
            },
          ]}
        />
      </div>
    </AdminShell>
  );
}
