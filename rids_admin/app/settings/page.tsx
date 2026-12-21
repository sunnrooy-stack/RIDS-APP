'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { adminFetch } from '@/lib/api/client';

export default function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    adminFetch<{ settings: Record<string, unknown> }>('/admin/settings')
      .then((r) => setSettings(r.settings))
      .catch(() => {});
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSavedMsg(null);
    const res = await adminFetch<{ settings: Record<string, unknown> }>(
      '/admin/settings',
      {
        method: 'PATCH',
        body: JSON.stringify(settings),
      },
    );
    setSettings(res.settings);
    setSavedMsg('System settings updated and recorded in audit log.');
  }

  return (
    <AdminShell title="Global Platform Settings">
      <form onSubmit={save} className="rids-card p-6 max-w-3xl space-y-4">
        {savedMsg && (
          <div className="p-3.5 rounded-xl bg-rids-blue/15 border border-rids-blue/50 text-xs text-rids-blue font-semibold">
            {savedMsg}
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-rids-softWhite/65">
              Company Name
            </label>
            <input
              value={String(settings.companyName ?? '')}
              onChange={(e) =>
                setSettings({ ...settings, companyName: e.target.value })
              }
              className="w-full rids-input px-3 py-2 text-sm mt-1"
            />
          </div>
          <div>
            <label className="text-xs text-rids-softWhite/65">
              Support Email
            </label>
            <input
              value={String(settings.supportEmail ?? '')}
              onChange={(e) =>
                setSettings({ ...settings, supportEmail: e.target.value })
              }
              className="w-full rids-input px-3 py-2 text-sm mt-1"
            />
          </div>
          <div>
            <label className="text-xs text-rids-softWhite/65">
              Support Phone
            </label>
            <input
              value={String(settings.supportPhone ?? '')}
              onChange={(e) =>
                setSettings({ ...settings, supportPhone: e.target.value })
              }
              className="w-full rids-input px-3 py-2 text-sm mt-1"
            />
          </div>
          <div>
            <label className="text-xs text-rids-softWhite/65">
              Dual-Approval Payout Threshold (₹)
            </label>
            <input
              type="number"
              value={Number(settings.dualApprovalThresholdInr ?? 10000)}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  dualApprovalThresholdInr: Number(e.target.value),
                })
              }
              className="w-full rids-input px-3 py-2 text-sm mt-1"
            />
          </div>
          <div>
            <label className="text-xs text-rids-softWhite/65">GST %</label>
            <input
              type="number"
              value={Number(settings.gstPercent ?? 5)}
              onChange={(e) =>
                setSettings({ ...settings, gstPercent: Number(e.target.value) })
              }
              className="w-full rids-input px-3 py-2 text-sm mt-1"
            />
          </div>
          <div>
            <label className="text-xs text-rids-softWhite/65">
              Payment Provider
            </label>
            <input
              value={String(settings.paymentProvider ?? 'razorpay_sandbox')}
              onChange={(e) =>
                setSettings({ ...settings, paymentProvider: e.target.value })
              }
              className="w-full rids-input px-3 py-2 text-sm mt-1"
            />
          </div>
        </div>
        <button
          type="submit"
          className="px-6 py-3 rids-btn-primary text-sm"
        >
          Save Global Configuration
        </button>
      </form>
    </AdminShell>
  );
}
