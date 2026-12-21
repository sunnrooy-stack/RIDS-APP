'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';
import { formatDateTime } from '@/lib/utils/format';

export default function AdminUsersPage() {
  const [admins, setAdmins] = useState<Array<Record<string, unknown>>>([]);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [sessions, setSessions] = useState<Array<Record<string, unknown>>>([]);
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('OPERATIONS_MANAGER');
  const [assignedCity, setAssignedCity] = useState('');

  async function load() {
    const [a, l, s] = await Promise.all([
      adminFetch<{ admins: Array<Record<string, unknown>> }>('/admin/admins'),
      adminFetch<{ logs: Array<Record<string, unknown>> }>('/admin/audit-logs'),
      adminFetch<{ sessions: Array<Record<string, unknown>> }>(
        '/admin/auth/sessions',
      ),
    ]);
    setAdmins(a.admins);
    setLogs(l.logs);
    setSessions(s.sessions);
  }

  useEffect(() => {
    load();
  }, []);

  async function createAdmin(e: React.FormEvent) {
    e.preventDefault();
    await adminFetch('/admin/admins', {
      method: 'POST',
      body: JSON.stringify({
        email,
        fullName,
        password,
        role,
        ...(assignedCity ? { assignedCity } : {}),
      }),
    });
    setEmail('');
    setFullName('');
    setPassword('');
    load();
  }

  async function setupMfa() {
    const res = await adminFetch<{ secret: string }>('/admin/auth/mfa/setup', {
      method: 'POST',
    });
    setMfaSecret(res.secret);
  }

  async function enableMfa() {
    await adminFetch('/admin/auth/mfa/enable', {
      method: 'POST',
      body: JSON.stringify({ code: mfaCode }),
    });
    setMfaSecret(null);
    setMfaCode('');
    load();
  }

  return (
    <AdminShell title="Admin Users, MFA & Audit Logs">
      <div className="space-y-6">
        {/* MFA & Session Controls */}
        <div className="rids-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-rids-blue">
                Two-Factor Authentication (TOTP 2FA)
              </h3>
              <p className="text-xs text-rids-softWhite/60">
                Protect your administrator session with Google Authenticator / Authy.
              </p>
            </div>
            <button
              onClick={setupMfa}
              className="px-4 py-2 rids-btn-primary text-xs"
            >
              Setup 2FA Secret
            </button>
          </div>
          {mfaSecret && (
            <div className="p-4 rounded-xl bg-rids-secondary/90 border border-rids-blue/35 space-y-2">
              <div className="text-xs text-rids-softWhite/85">
                Add this TOTP Secret to your Authenticator App:{' '}
                <span className="font-mono font-bold text-rids-blue">
                  {mfaSecret}
                </span>
              </div>
              <div className="flex gap-2">
                <input
                  placeholder="6-digit code"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  className="rids-input px-3 py-1.5 text-xs"
                />
                <button
                  onClick={enableMfa}
                  className="px-4 py-1.5 rids-btn-primary text-xs"
                >
                  Enable 2FA
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Create Admin Form */}
        <form
          onSubmit={createAdmin}
          className="rids-card p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
        >
          <input
            required
            placeholder="Full Name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="rids-input px-3 py-2 text-xs"
          />
          <input
            required
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rids-input px-3 py-2 text-xs"
          />
          <input
            required
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rids-input px-3 py-2 text-xs"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="rids-input px-3 py-2 text-xs"
          >
            <option value="SUPER_ADMIN">SUPER ADMIN</option>
            <option value="CITY_ADMIN">CITY ADMIN</option>
            <option value="OPERATIONS_MANAGER">OPERATIONS MANAGER</option>
            <option value="FINANCE_MANAGER">FINANCE MANAGER</option>
            <option value="CUSTOMER_SUPPORT">CUSTOMER SUPPORT</option>
            <option value="COMPLIANCE_OFFICER">COMPLIANCE OFFICER</option>
          </select>
          <input
            placeholder="Assigned City (for City Admin)"
            value={assignedCity}
            onChange={(e) => setAssignedCity(e.target.value)}
            className="rids-input px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="py-2.5 rids-btn-primary text-xs"
          >
            Create Admin
          </button>
        </form>

        <DataTable
          rows={admins}
          columns={[
            { key: 'name', header: 'Name', render: (a) => String(a.fullName) },
            { key: 'email', header: 'Email', render: (a) => String(a.email) },
            {
              key: 'role',
              header: 'Role',
              render: (a) => (
                <span className="font-bold text-rids-blue">{String(a.role)}</span>
              ),
            },
            {
              key: 'city',
              header: 'City Scope',
              render: (a) => String(a.assignedCity ?? 'All Cities'),
            },
            {
              key: 'mfa',
              header: '2FA',
              render: (a) => (
                <StatusBadge status={a.mfaEnabled ? 'ACTIVE' : 'PENDING'} />
              ),
            },
            {
              key: 'act',
              header: 'Account',
              render: (a) => (
                <StatusBadge status={a.isActive ? 'ACTIVE' : 'SUSPENDED'} />
              ),
            },
          ]}
        />

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-rids-softWhite">
            Active Admin Sessions ({sessions.length})
          </h3>
          <DataTable
            rows={sessions}
            columns={[
              { key: 'ip', header: 'IP', render: (s) => String(s.ipAddress) },
              {
                key: 'ua',
                header: 'Device / Agent',
                render: (s) => (
                  <div className="max-w-xs truncate text-xs">
                    {String(s.userAgent)}
                  </div>
                ),
              },
              {
                key: 'st',
                header: 'Status',
                render: (s) => (
                  <StatusBadge status={s.revoked ? 'REVOKED' : 'ACTIVE'} />
                ),
              },
              {
                key: 'dt',
                header: 'Created',
                render: (s) => formatDateTime(String(s.createdAt)),
              },
            ]}
          />
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-rids-blue">
            Immutable Admin Activity Audit Logs
          </h3>
          <DataTable
            rows={logs}
            columns={[
              {
                key: 'adm',
                header: 'Admin',
                render: (l) => `${String(l.admin_email)} (${String(l.admin_role)})`,
              },
              { key: 'act', header: 'Action', render: (l) => String(l.action) },
              {
                key: 'tgt',
                header: 'Target',
                render: (l) =>
                  `${String(l.target_type)} ${String(l.target_id ?? '')}`,
              },
              {
                key: 'rsn',
                header: 'Reason',
                render: (l) => String(l.reason ?? '-'),
              },
              {
                key: 'dt',
                header: 'Timestamp',
                render: (l) => formatDateTime(String(l.created_at)),
              },
            ]}
          />
        </div>
      </div>
    </AdminShell>
  );
}
