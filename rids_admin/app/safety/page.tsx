'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { formatDateTime } from '@/lib/utils/format';

export default function SafetyPage() {
  const [incidents, setIncidents] = useState<Array<Record<string, unknown>>>([]);

  async function load() {
    const res = await adminFetch<{ incidents: Array<Record<string, unknown>> }>(
      '/admin/incidents',
    );
    setIncidents(res.incidents);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAction(id: string, status: string) {
    const resolutionNotes =
      window.prompt('Safety escalation / emergency response notes:') ?? '';
    await adminFetch(`/admin/incidents/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, resolutionNotes }),
    });
    load();
  }

  return (
    <AdminShell title="Safety & Emergency SOS Dashboard">
      <div className="space-y-4">
        <div className="p-4 rids-card-crimson text-xs text-rids-softWhite font-medium">
          Operational Policy: Received SOS alerts indicate alerts delivered to the RIDS Safety Desk. Confirm direct contact with the passenger/driver and local emergency services (112) before marking an incident resolved.
        </div>

        <DataTable
          rows={incidents}
          columns={[
            {
              key: 'bk',
              header: 'Ride / Booking',
              render: (i) =>
                String(i.booking_code ?? i.trip_id ?? 'Non-trip SOS'),
            },
            {
              key: 'cust',
              header: 'Customer',
              render: (i) => String(i.customer_name ?? i.user_id),
            },
            {
              key: 'loc',
              header: 'Authorized Coordinates',
              render: (i) =>
                i.lat != null ? `${i.lat}, ${i.lng}` : 'Not provided',
            },
            { key: 'notes', header: 'Notes', render: (i) => String(i.notes ?? '-') },
            {
              key: 'st',
              header: 'Status',
              render: (i) => <StatusBadge status={String(i.status)} />,
            },
            {
              key: 'dt',
              header: 'Reported',
              render: (i) => formatDateTime(String(i.created_at)),
            },
            {
              key: 'act',
              header: 'Response',
              render: (i) => (
                <div className="flex gap-1.5">
                  <button
                    onClick={() => handleAction(String(i.id), 'ESCALATED')}
                    className="px-2.5 py-1 rids-btn-crimson text-xs"
                  >
                    Escalate
                  </button>
                  <button
                    onClick={() => handleAction(String(i.id), 'RESOLVED')}
                    className="px-2.5 py-1 rids-btn-primary text-xs"
                  >
                    Resolve
                  </button>
                </div>
              ),
            },
          ]}
        />
      </div>
    </AdminShell>
  );
}
