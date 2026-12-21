'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';

interface DocRow {
  id: string;
  driverId: string;
  driverName: string;
  workingCity: string;
  registrationNumber: string;
  docType: string;
  docNumber: string;
  expiryDate: string | null;
  isExpired: boolean;
  status: string;
  rejectionReason: string | null;
}

export default function DocumentsPage() {
  const [docs, setDocs] = useState<DocRow[]>([]);

  async function load() {
    const res = await adminFetch<{ documents: DocRow[] }>('/admin/documents');
    setDocs(res.documents);
  }

  useEffect(() => {
    load();
  }, []);

  async function review(id: string, status: string) {
    const reason =
      status === 'REJECTED' || status === 'PENDING'
        ? (window.prompt('Reason / Re-upload instructions:') ?? '')
        : 'Verified by Compliance';
    await adminFetch(`/admin/documents/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ status, reason }),
    });
    load();
  }

  const expiredCount = docs.filter(
    (d) => d.isExpired || d.status === 'EXPIRED',
  ).length;

  return (
    <AdminShell title="Driver Document Verification">
      <div className="space-y-4">
        {expiredCount > 0 && (
          <div className="p-4 rids-card-crimson text-xs text-rids-softWhite font-semibold">
            Alert: {expiredCount} submitted document(s) have expired and require renewal before driver dispatch.
          </div>
        )}

        <DataTable
          rows={docs}
          columns={[
            { key: 'driver', header: 'Driver', render: (d) => d.driverName },
            { key: 'city', header: 'City', render: (d) => d.workingCity },
            {
              key: 'type',
              header: 'Document Type',
              render: (d) => d.docType.replaceAll('_', ' '),
            },
            { key: 'num', header: 'Masked Ref', render: (d) => d.docNumber },
            {
              key: 'exp',
              header: 'Expiry Date',
              render: (d) => (
                <span className={d.isExpired ? 'text-rids-crimson font-bold' : ''}>
                  {d.expiryDate ?? 'N/A'}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (d) => <StatusBadge status={d.status} />,
            },
            {
              key: 'actions',
              header: 'Compliance Review',
              render: (d) => (
                <div className="flex gap-1.5">
                  <button
                    onClick={() => review(d.id, 'APPROVED')}
                    className="px-2.5 py-1 rounded-lg rids-btn-primary text-xs"
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => review(d.id, 'REJECTED')}
                    className="px-2.5 py-1 rounded-lg border border-rids-crimson/60 text-rids-crimson text-xs hover:bg-rids-crimson/15"
                  >
                    Reject
                  </button>
                  <button
                    onClick={() => review(d.id, 'PENDING')}
                    className="px-2.5 py-1 rounded-lg border border-rids-glassBorder text-rids-softWhite text-xs hover:border-rids-blue/50"
                  >
                    Re-upload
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
