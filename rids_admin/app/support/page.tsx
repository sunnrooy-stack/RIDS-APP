'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { formatDateTime } from '@/lib/utils/format';

export default function SupportPage() {
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);

  async function load() {
    const res = await adminFetch<{ tickets: Array<Record<string, unknown>> }>(
      '/admin/support/tickets',
    );
    setTickets(res.tickets);
  }

  useEffect(() => {
    load();
  }, []);

  async function updateStatus(id: string, status: string) {
    const notes = window.prompt('Resolution / investigation notes:') ?? '';
    await adminFetch(`/admin/support/tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, resolutionNotes: notes }),
    });
    load();
  }

  return (
    <AdminShell title="Customer & Driver Support Centre">
      <DataTable
        rows={tickets}
        columns={[
          {
            key: 'src',
            header: 'Source',
            render: (t) => (
              <span className="font-bold text-rids-blue">
                {String(t.source ?? 'CUSTOMER')}
              </span>
            ),
          },
          {
            key: 'req',
            header: 'Requester',
            render: (t) => String(t.requester_name ?? '-'),
          },
          { key: 'cat', header: 'Category', render: (t) => String(t.category) },
          { key: 'subj', header: 'Subject', render: (t) => String(t.subject) },
          {
            key: 'status',
            header: 'Status',
            render: (t) => <StatusBadge status={String(t.status)} />,
          },
          {
            key: 'dt',
            header: 'Created',
            render: (t) => formatDateTime(String(t.created_at)),
          },
          {
            key: 'act',
            header: 'Workflow',
            render: (t) => (
              <div className="flex gap-1.5">
                <button
                  onClick={() => updateStatus(String(t.id), 'IN_PROGRESS')}
                  className="px-2.5 py-1 rounded-lg border border-rids-blue/50 text-rids-blue text-xs hover:bg-rids-blue/15"
                >
                  In Progress
                </button>
                <button
                  onClick={() => updateStatus(String(t.id), 'RESOLVED')}
                  className="px-2.5 py-1 rids-btn-primary text-xs"
                >
                  Resolve
                </button>
              </div>
            ),
          },
        ]}
      />
    </AdminShell>
  );
}
