'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch, AdminApiError } from '@/lib/api/client';

export default function CitiesPage() {
  const [cities, setCities] = useState<Array<Record<string, unknown>>>([]);
  const [stateName, setStateName] = useState('');
  const [cityName, setCityName] = useState('');
  const [zones, setZones] = useState('Central Zone, Tech Park');
  const [pinCodes, setPinCodes] = useState('560001');
  const [licenceNumber, setLicenceNumber] = useState('');
  const [regulatoryVerified, setRegulatoryVerified] = useState(false);
  const [operatingStatus, setOperatingStatus] = useState<'ACTIVE' | 'PAUSED'>(
    'PAUSED',
  );
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    const res = await adminFetch<{ cities: Array<Record<string, unknown>> }>(
      '/admin/cities',
    );
    setCities(res.cities);
  }

  useEffect(() => {
    load();
  }, []);

  async function saveCity(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await adminFetch('/admin/cities', {
        method: 'POST',
        body: JSON.stringify({
          state: stateName,
          city: cityName,
          serviceZones: zones
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          pinCodes,
          availableCategories: ['BIKE', 'AUTO', 'MINI_CAB', 'SEDAN', 'SUV'],
          regulatoryVerified,
          operatingStatus,
          licenceNumber: licenceNumber || undefined,
        }),
      });
      setStateName('');
      setCityName('');
      load();
    } catch (e) {
      setErr(e instanceof AdminApiError ? e.message : 'Failed to save city');
    }
  }

  return (
    <AdminShell title="City & Service Area Management">
      <div className="space-y-6">
        {err && (
          <div className="p-3.5 rids-card-crimson text-xs text-rids-softWhite">
            {err}
          </div>
        )}

        <form
          onSubmit={saveCity}
          className="rids-card p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="text-[11px] text-rids-softWhite/65">State</label>
            <input
              required
              placeholder="Maharashtra"
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">City</label>
            <input
              required
              placeholder="Pune"
              value={cityName}
              onChange={(e) => setCityName(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Service Zones
            </label>
            <input
              value={zones}
              onChange={(e) => setZones(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              PIN Codes
            </label>
            <input
              value={pinCodes}
              onChange={(e) => setPinCodes(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">
              Aggregator Licence
            </label>
            <input
              placeholder="MH-AGG-2026"
              value={licenceNumber}
              onChange={(e) => setLicenceNumber(e.target.value)}
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            />
          </div>
          <div>
            <label className="text-[11px] text-rids-softWhite/65">Status</label>
            <select
              value={operatingStatus}
              onChange={(e) =>
                setOperatingStatus(e.target.value as 'ACTIVE' | 'PAUSED')
              }
              className="w-full rids-input px-3 py-2 text-xs mt-1"
            >
              <option value="PAUSED">PAUSED</option>
              <option value="ACTIVE">ACTIVE</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-rids-softWhite/85 py-2">
            <input
              type="checkbox"
              checked={regulatoryVerified}
              onChange={(e) => setRegulatoryVerified(e.target.checked)}
              className="accent-rids-blue"
            />
            Regulatory Verified
          </label>
          <button
            type="submit"
            className="py-2.5 rids-btn-primary text-xs"
          >
            Add / Update City
          </button>
        </form>

        <DataTable
          rows={cities}
          columns={[
            { key: 'city', header: 'City', render: (c) => String(c.city) },
            { key: 'state', header: 'State', render: (c) => String(c.state) },
            {
              key: 'zones',
              header: 'Zones',
              render: (c) => ((c.serviceZones as string[]) ?? []).join(', '),
            },
            {
              key: 'pins',
              header: 'PIN Codes',
              render: (c) => String(c.pinCodes),
            },
            {
              key: 'lic',
              header: 'Licence',
              render: (c) => String(c.licenceNumber ?? 'Pending'),
            },
            {
              key: 'reg',
              header: 'Regulatory',
              render: (c) => (
                <StatusBadge
                  status={c.regulatoryVerified ? 'APPROVED' : 'PENDING'}
                />
              ),
            },
            {
              key: 'op',
              header: 'Operating',
              render: (c) => (
                <StatusBadge status={String(c.operatingStatus)} />
              ),
            },
          ]}
        />
      </div>
    </AdminShell>
  );
}
