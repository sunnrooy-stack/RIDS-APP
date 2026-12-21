'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { adminFetch } from '@/lib/api/client';
import { formatDateTime } from '@/lib/utils/format';

export default function NotificationsPage() {
  const [list, setList] = useState<Array<Record<string, unknown>>>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetAudience, setTargetAudience] = useState('ALL_CUSTOMERS');
  const [channel, setChannel] = useState('BOTH');
  const [targetCategory, setTargetCategory] = useState('');

  async function load() {
    const res = await adminFetch<{
      announcements: Array<Record<string, unknown>>;
    }>('/admin/notifications/announcements');
    setList(res.announcements);
  }

  useEffect(() => {
    load();
  }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    await adminFetch('/admin/notifications/announcements', {
      method: 'POST',
      body: JSON.stringify({
        title,
        body,
        targetAudience,
        channel,
        ...(targetCategory ? { targetCategory } : {}),
      }),
    });
    setTitle('');
    setBody('');
    load();
  }

  return (
    <AdminShell title="Notification & Announcement Centre">
      <div className="space-y-6">
        <form
          onSubmit={send}
          className="rids-card p-5 grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          <input
            required
            placeholder="Announcement Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rids-input px-3 py-2 text-xs"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              className="rids-input px-3 py-2 text-xs"
            >
              <option value="ALL_CUSTOMERS">All Customers</option>
              <option value="ALL_DRIVERS">All Drivers</option>
              <option value="VEHICLE_CATEGORY">By Vehicle Category</option>
            </select>
            <select
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              className="rids-input px-3 py-2 text-xs"
            >
              <option value="BOTH">Push + In-App</option>
              <option value="PUSH">FCM Push Only</option>
              <option value="IN_APP">In-App Only</option>
            </select>
          </div>
          {targetAudience === 'VEHICLE_CATEGORY' && (
            <select
              value={targetCategory}
              onChange={(e) => setTargetCategory(e.target.value)}
              className="rids-input px-3 py-2 text-xs"
            >
              <option value="">Select Vehicle Category</option>
              <option value="BIKE">BIKE</option>
              <option value="AUTO">AUTO</option>
              <option value="MINI_CAB">MINI_CAB</option>
              <option value="SEDAN">SEDAN</option>
              <option value="SUV">SUV</option>
            </select>
          )}
          <textarea
            required
            rows={2}
            placeholder="Message body..."
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="md:col-span-2 rids-input px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="md:col-span-2 py-2.5 rids-btn-primary text-xs"
          >
            Dispatch Announcement
          </button>
        </form>

        <DataTable
          rows={list}
          columns={[
            { key: 'title', header: 'Title', render: (a) => String(a.title) },
            { key: 'body', header: 'Message', render: (a) => String(a.body) },
            {
              key: 'aud',
              header: 'Audience',
              render: (a) => String(a.target_audience),
            },
            { key: 'ch', header: 'Channel', render: (a) => String(a.channel) },
            {
              key: 'sent',
              header: 'Sent At',
              render: (a) => formatDateTime(String(a.sent_at ?? a.created_at)),
            },
          ]}
        />
      </div>
    </AdminShell>
  );
}
