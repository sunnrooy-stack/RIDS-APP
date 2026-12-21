'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { KpiCard } from '@/components/widgets/KpiCard';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { formatDateTime, formatINR } from '@/lib/utils/format';

export default function SubscriptionsPage() {
  const [data, setData] = useState<{
    metrics: Record<string, number>;
    plans: Array<Record<string, unknown>>;
    subscriptions: Array<Record<string, unknown>>;
  } | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [priceInr, setPriceInr] = useState(19);
  const [durationDays, setDurationDays] = useState(1);
  const [platformFeePercent, setPlatformFeePercent] = useState(0);

  const load = useCallback(async () => {
    const res = await adminFetch<{
      metrics: Record<string, number>;
      plans: Array<Record<string, unknown>>;
      subscriptions: Array<Record<string, unknown>>;
    }>('/admin/subscriptions');
    setData(res);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function savePlan(e: React.FormEvent) {
    e.preventDefault();
    await adminFetch('/admin/subscription-plans', {
      method: 'POST',
      body: JSON.stringify({
        code,
        name,
        description: `${name} — ${formatINR(priceInr)} for ${durationDays} day(s)`,
        priceInr: Number(priceInr),
        durationDays: Number(durationDays),
        platformFeePercent: Number(platformFeePercent),
        features: [
          `${formatINR(priceInr)} for ${durationDays} day(s)`,
          `${platformFeePercent}% platform fee`,
        ],
        active: true,
      }),
    });
    setCode('');
    setName('');
    load();
  }

  return (
    <AdminShell title="Driver Subscription Management">
      <div className="space-y-6">
        {data && (
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
            <KpiCard
              title="Total Sub Revenue"
              value={formatINR(data.metrics.totalSubscriptionRevenue)}
              accent="blue"
            />
            <KpiCard
              title="Daily Pro Revenue"
              value={formatINR(data.metrics.dailySubscriptionRevenue)}
              accent="blue"
            />
            <KpiCard
              title="Monthly Pro Revenue"
              value={formatINR(data.metrics.monthlySubscriptionRevenue)}
              accent="softWhite"
            />
            <KpiCard
              title="Active Subscriptions"
              value={data.metrics.activeSubscriptions}
              accent="blue"
            />
            <KpiCard
              title="Expired"
              value={data.metrics.expiredSubscriptions}
            />
            <KpiCard
              title="Failed Payments"
              value={data.metrics.failedPayments}
              accent="crimson"
            />
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {data?.plans.map((p) => (
            <div key={String(p.code)} className="rids-card p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-black text-rids-blue">
                  {String(p.name)} ({String(p.code)})
                </span>
                <StatusBadge status={p.active ? 'ACTIVE' : 'PAUSED'} />
              </div>
              <div className="text-2xl font-black text-rids-softWhite">
                {formatINR(Number(p.priceInr))}{' '}
                <span className="text-xs text-rids-softWhite/55">
                  / {String(p.durationDays)} day(s)
                </span>
              </div>
              <div className="text-xs text-rids-blue font-semibold">
                Platform Fee: {String(p.platformFeePercent)}%
              </div>
              <p className="text-xs text-rids-softWhite/60">
                {String(p.description)}
              </p>
            </div>
          ))}
        </div>

        <form
          onSubmit={savePlan}
          className="rids-card p-5 grid grid-cols-2 md:grid-cols-6 gap-3 items-end"
        >
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Plan Code
            </label>
            <input
              required
              placeholder="WEEKLY_PRO"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Plan Name
            </label>
            <input
              required
              placeholder="Weekly Pro"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Price (₹)
            </label>
            <input
              type="number"
              value={priceInr}
              onChange={(e) => setPriceInr(Number(e.target.value))}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Validity (Days)
            </label>
            <input
              type="number"
              value={durationDays}
              onChange={(e) => setDurationDays(Number(e.target.value))}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">Fee %</label>
            <input
              type="number"
              value={platformFeePercent}
              onChange={(e) => setPlatformFeePercent(Number(e.target.value))}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <button
            type="submit"
            className="py-2.5 rids-btn-primary text-xs"
          >
            Save / Update Plan
          </button>
        </form>

        <DataTable
          rows={data?.subscriptions ?? []}
          columns={[
            { key: 'drv', header: 'Driver', render: (s) => String(s.driverName) },
            { key: 'plan', header: 'Plan', render: (s) => String(s.planName) },
            {
              key: 'amt',
              header: 'Amount',
              render: (s) => formatINR(Number(s.amountInr)),
            },
            {
              key: 'status',
              header: 'Status',
              render: (s) => <StatusBadge status={String(s.status)} />,
            },
            {
              key: 'exp',
              header: 'Expires',
              render: (s) => formatDateTime(s.expiresAt as string | null),
            },
          ]}
        />
      </div>
    </AdminShell>
  );
}
