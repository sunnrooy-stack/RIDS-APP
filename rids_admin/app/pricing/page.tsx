'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { formatINR } from '@/lib/utils/format';

interface FareConfig {
  id: string;
  city: string;
  vehicleCategory: string;
  baseFare: number;
  perKm: number;
  perMin: number;
  minFare: number;
  waitingFee: number;
  cancellationFee: number;
  nightChargePercent: number;
  peakMultiplier: number;
  taxPercent: number;
  customerDiscountPercent: number;
  platformFeePercent: number;
  version: number;
  active: boolean;
}

export default function PricingPage() {
  const [configs, setConfigs] = useState<FareConfig[]>([]);
  const [city, setCity] = useState('Bengaluru');
  const [vehicleCategory, setVehicleCategory] = useState('AUTO');
  const [baseFare, setBaseFare] = useState(30);
  const [perKm, setPerKm] = useState(12);
  const [perMin, setPerMin] = useState(1.5);
  const [minFare, setMinFare] = useState(45);
  const [peakMultiplier, setPeakMultiplier] = useState(1.0);
  const [taxPercent, setTaxPercent] = useState(5);
  const [platformFeePercent, setPlatformFeePercent] = useState(15);
  const [reason, setReason] = useState('');
  const [previewKm, setPreviewKm] = useState(6);
  const [previewMin, setPreviewMin] = useState(15);

  async function load() {
    const res = await adminFetch<{ configs: FareConfig[] }>('/admin/pricing');
    setConfigs(res.configs);
  }

  useEffect(() => {
    load();
  }, []);

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    await adminFetch('/admin/pricing', {
      method: 'POST',
      body: JSON.stringify({
        city,
        vehicleCategory,
        baseFare: Number(baseFare),
        perKm: Number(perKm),
        perMin: Number(perMin),
        minFare: Number(minFare),
        peakMultiplier: Number(peakMultiplier),
        taxPercent: Number(taxPercent),
        platformFeePercent: Number(platformFeePercent),
        reason: reason || 'Published via RIDS Admin Pricing Control',
      }),
    });
    setReason('');
    load();
  }

  const rawCalc = Math.max(
    minFare,
    (baseFare + previewKm * perKm + previewMin * perMin) * peakMultiplier,
  );
  const previewTotal = rawCalc + (rawCalc * taxPercent) / 100;

  return (
    <AdminShell title="Fare & Pricing Control Centre">
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form
            onSubmit={handlePublish}
            className="rids-card p-5 lg:col-span-2 grid grid-cols-2 sm:grid-cols-3 gap-3"
          >
            <div className="col-span-2 sm:col-span-3 text-sm font-bold text-rids-softWhite">
              Publish New Versioned Fare Card
            </div>
            <div>
              <label className="text-[11px] text-rids-softWhite/65">City</label>
              <input
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rids-input px-3 py-2 text-xs mt-1"
              />
            </div>
            <div>
              <label className="text-[11px] text-rids-softWhite/65">
                Vehicle
              </label>
              <select
                value={vehicleCategory}
                onChange={(e) => setVehicleCategory(e.target.value)}
                className="w-full rids-input px-3 py-2 text-xs mt-1"
              >
                <option value="BIKE">BIKE</option>
                <option value="AUTO">AUTO</option>
                <option value="MINI_CAB">MINI_CAB</option>
                <option value="SEDAN">SEDAN</option>
                <option value="SUV">SUV</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-rids-softWhite/65">
                Base Fare (₹)
              </label>
              <input
                type="number"
                value={baseFare}
                onChange={(e) => setBaseFare(Number(e.target.value))}
                className="w-full rids-input px-3 py-2 text-xs mt-1"
              />
            </div>
            <div>
              <label className="text-[11px] text-rids-softWhite/65">
                Per KM (₹)
              </label>
              <input
                type="number"
                step="0.5"
                value={perKm}
                onChange={(e) => setPerKm(Number(e.target.value))}
                className="w-full rids-input px-3 py-2 text-xs mt-1"
              />
            </div>
            <div>
              <label className="text-[11px] text-rids-softWhite/65">
                Per Min (₹)
              </label>
              <input
                type="number"
                step="0.5"
                value={perMin}
                onChange={(e) => setPerMin(Number(e.target.value))}
                className="w-full rids-input px-3 py-2 text-xs mt-1"
              />
            </div>
            <div>
              <label className="text-[11px] text-rids-softWhite/65">
                Min Fare (₹)
              </label>
              <input
                type="number"
                value={minFare}
                onChange={(e) => setMinFare(Number(e.target.value))}
                className="w-full rids-input px-3 py-2 text-xs mt-1"
              />
            </div>
            <div>
              <label className="text-[11px] text-rids-softWhite/65">
                Peak Multiplier
              </label>
              <input
                type="number"
                step="0.1"
                value={peakMultiplier}
                onChange={(e) => setPeakMultiplier(Number(e.target.value))}
                className="w-full rids-input px-3 py-2 text-xs mt-1"
              />
            </div>
            <div>
              <label className="text-[11px] text-rids-softWhite/65">
                GST %
              </label>
              <input
                type="number"
                value={taxPercent}
                onChange={(e) => setTaxPercent(Number(e.target.value))}
                className="w-full rids-input px-3 py-2 text-xs mt-1"
              />
            </div>
            <div>
              <label className="text-[11px] text-rids-softWhite/65">
                Platform Fee %
              </label>
              <input
                type="number"
                value={platformFeePercent}
                onChange={(e) => setPlatformFeePercent(Number(e.target.value))}
                className="w-full rids-input px-3 py-2 text-xs mt-1"
              />
            </div>
            <div className="col-span-2 sm:col-span-3 flex gap-2 items-center pt-1">
              <input
                placeholder="Reason for pricing update..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="flex-1 rids-input px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rids-btn-primary text-xs"
              >
                Publish New Version
              </button>
            </div>
          </form>

          {/* Fare Calculator Preview */}
          <div className="rids-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-rids-blue">
              Live Fare Calculator Preview
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-rids-softWhite/65">
                  Distance (KM)
                </label>
                <input
                  type="number"
                  value={previewKm}
                  onChange={(e) => setPreviewKm(Number(e.target.value))}
                  className="w-full rids-input px-3 py-2 text-xs mt-1"
                />
              </div>
              <div>
                <label className="text-[11px] text-rids-softWhite/65">
                  Duration (Min)
                </label>
                <input
                  type="number"
                  value={previewMin}
                  onChange={(e) => setPreviewMin(Number(e.target.value))}
                  className="w-full rids-input px-3 py-2 text-xs mt-1"
                />
              </div>
            </div>
            <div className="p-4 rounded-xl bg-rids-secondary/90 border border-rids-blue/35">
              <div className="text-xs text-rids-softWhite/65">
                Estimated Customer Fare ({city} • {vehicleCategory})
              </div>
              <div className="text-3xl font-black text-rids-blue mt-1">
                {formatINR(previewTotal)}
              </div>
              <div className="text-[11px] text-rids-softWhite/50 mt-1">
                Does not retroactively modify existing completed trips.
              </div>
            </div>
          </div>
        </div>

        <DataTable
          rows={configs}
          columns={[
            { key: 'city', header: 'City', render: (c) => c.city },
            {
              key: 'cat',
              header: 'Category',
              render: (c) => (
                <span className="font-bold text-rids-blue">
                  {c.vehicleCategory}
                </span>
              ),
            },
            { key: 'ver', header: 'Version', render: (c) => `v${c.version}` },
            { key: 'base', header: 'Base', render: (c) => formatINR(c.baseFare) },
            { key: 'km', header: 'Per KM', render: (c) => formatINR(c.perKm) },
            { key: 'min', header: 'Min Fare', render: (c) => formatINR(c.minFare) },
            { key: 'peak', header: 'Peak', render: (c) => `${c.peakMultiplier}x` },
            {
              key: 'fee',
              header: 'Platform %',
              render: (c) => `${c.platformFeePercent}%`,
            },
            {
              key: 'active',
              header: 'Status',
              render: (c) => (
                <StatusBadge status={c.active ? 'ACTIVE' : 'ARCHIVED'} />
              ),
            },
          ]}
        />
      </div>
    </AdminShell>
  );
}
