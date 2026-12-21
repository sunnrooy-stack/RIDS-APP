'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { formatDateTime, formatINR } from '@/lib/utils/format';

export default function CouponsPage() {
  const [coupons, setCoupons] = useState<Array<Record<string, unknown>>>([]);
  const [referrals, setReferrals] = useState<Array<Record<string, unknown>>>([]);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [discountType, setDiscountType] = useState('FLAT');
  const [discountValue, setDiscountValue] = useState(50);
  const [maxDiscount, setMaxDiscount] = useState(50);
  const [minBookingAmount, setMinBookingAmount] = useState(100);
  const [city, setCity] = useState('');

  async function load() {
    const res = await adminFetch<{
      coupons: Array<Record<string, unknown>>;
      referrals: Array<Record<string, unknown>>;
    }>('/admin/coupons');
    setCoupons(res.coupons);
    setReferrals(res.referrals);
  }

  useEffect(() => {
    load();
  }, []);

  async function saveCoupon(e: React.FormEvent) {
    e.preventDefault();
    const expiresAt = new Date(
      Date.now() + 90 * 24 * 60 * 60 * 1000,
    ).toISOString();
    await adminFetch('/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code,
        title,
        description: `${title} (Min ₹${minBookingAmount})`,
        discountType,
        discountValue: Number(discountValue),
        maxDiscount: Number(maxDiscount),
        minBookingAmount: Number(minBookingAmount),
        city: city || undefined,
        expiresAt,
        active: true,
      }),
    });
    setCode('');
    setTitle('');
    load();
  }

  async function toggleActive(c: Record<string, unknown>) {
    await adminFetch('/admin/coupons', {
      method: 'POST',
      body: JSON.stringify({
        code: c.code,
        title: c.title,
        description: c.description,
        discountType: c.discountType,
        discountValue: Number(c.discountValue),
        maxDiscount: Number(c.maxDiscount),
        minBookingAmount: Number(c.minBookingAmount),
        expiresAt: c.expiresAt,
        active: !(c.active as boolean),
      }),
    });
    load();
  }

  return (
    <AdminShell title="Coupons & Referral Management">
      <div className="space-y-6">
        <form
          onSubmit={saveCoupon}
          className="rids-card p-5 grid grid-cols-2 md:grid-cols-7 gap-3 items-end"
        >
          <div>
            <label className="text-[11px] text-rids-softWhite/65">Code</label>
            <input
              required
              placeholder="RIDS100"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">Title</label>
            <input
              required
              placeholder="Festival Offer"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">Type</label>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            >
              <option value="FLAT">FLAT (₹)</option>
              <option value="PERCENTAGE">PERCENT (%)</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Value / Max ₹
            </label>
            <input
              type="number"
              value={discountValue}
              onChange={(e) => {
                setDiscountValue(Number(e.target.value));
                setMaxDiscount(Number(e.target.value));
              }}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Min Fare ₹
            </label>
            <input
              type="number"
              min={0}
              value={minBookingAmount}
              onChange={(e) => setMinBookingAmount(Number(e.target.value))}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">City</label>
            <input
              placeholder="City (Optional)"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <button
            type="submit"
            className="py-2.5 rids-btn-primary text-xs"
          >
            Create Coupon
          </button>
        </form>

        <DataTable
          rows={coupons}
          columns={[
            {
              key: 'code',
              header: 'Code',
              render: (c) => (
                <span className="font-bold text-rids-blue">
                  {String(c.code)}
                </span>
              ),
            },
            { key: 'title', header: 'Title', render: (c) => String(c.title) },
            {
              key: 'disc',
              header: 'Discount',
              render: (c) =>
                c.discountType === 'PERCENTAGE'
                  ? `${c.discountValue}% (Max ${formatINR(Number(c.maxDiscount))})`
                  : formatINR(Number(c.discountValue)),
            },
            {
              key: 'city',
              header: 'City',
              render: (c) => String(c.city ?? 'All'),
            },
            {
              key: 'uses',
              header: 'Redemptions',
              render: (c) =>
                `${String(c.redemptions)} (${formatINR(Number(c.totalDiscountGiven))})`,
            },
            {
              key: 'exp',
              header: 'Expires',
              render: (c) => formatDateTime(String(c.expiresAt)),
            },
            {
              key: 'act',
              header: 'Status',
              render: (c) => (
                <button onClick={() => toggleActive(c)}>
                  <StatusBadge status={c.active ? 'ACTIVE' : 'PAUSED'} />
                </button>
              ),
            },
          ]}
        />

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-rids-blue">
            Referral Rewards History ({referrals.length})
          </h3>
          <DataTable
            rows={referrals}
            columns={[
              {
                key: 'ref',
                header: 'Referrer',
                render: (r) => String(r.referrer_name ?? r.referrer_user_id),
              },
              {
                key: 'new',
                header: 'Referred User',
                render: (r) => String(r.referred_name ?? r.referred_user_id),
              },
              {
                key: 'amt',
                header: 'Reward',
                render: (r) => formatINR(Number(r.reward_amount)),
              },
              {
                key: 'st',
                header: 'Status',
                render: (r) => <StatusBadge status={String(r.status)} />,
              },
            ]}
          />
        </div>
      </div>
    </AdminShell>
  );
}
