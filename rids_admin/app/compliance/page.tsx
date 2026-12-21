'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';

type TabKey =
  | 'privacy'
  | 'breaches'
  | 'retention'
  | 'legal'
  | 'audit'
  | 'licences';

interface ComplianceOverview {
  summary: {
    totalPrivacyRequests: number;
    openPrivacyRequests: number;
    pendingDeletionRequests: number;
    openBreachIncidents: number;
    openCriticalHighFindings?: number;
    certInIctRetentionDays: number;
    dpdpRule6SecurityLogDays: number;
    minorGuardianPending: number;
  };
  privacyContact: {
    dpoName: string;
    dpoEmail: string;
    dpoPhone: string;
    certInPocEmail: string;
  };
  encryptionAndBackupStatus?: {
    fieldEncryption: string;
    transportEncryption: string;
    cluster2SecurityDbConfigured: boolean;
    cluster1PrimaryDbConfigured: boolean;
    backupPolicy: string;
  };
  requests: Array<Record<string, unknown>>;
  pendingDeletions: Array<Record<string, unknown>>;
  consentStats: Array<Record<string, unknown>>;
  breaches: Array<Record<string, unknown>>;
  retentionSchedule: Array<Record<string, unknown>>;
  retentionJobRuns?: Array<Record<string, unknown>>;
  processors: Array<Record<string, unknown>>;
  legalRegister: Array<Record<string, unknown>>;
  documents?: Array<Record<string, unknown>>;
  auditFindings?: Array<Record<string, unknown>>;
  evidenceRegister?: Array<Record<string, unknown>>;
  childConsents: Array<Record<string, unknown>>;
  ntpChecks: Array<Record<string, unknown>>;
  recentAudits: Array<Record<string, unknown>>;
}

export default function CompliancePage() {
  const [tab, setTab] = useState<TabKey>('privacy');
  const [overview, setOverview] = useState<ComplianceOverview | null>(null);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [ntpLoading, setNtpLoading] = useState(false);

  // Breach form state
  const [breachTitle, setBreachTitle] = useState('');
  const [breachSeverity, setBreachSeverity] = useState('HIGH');
  const [breachAffectedCount, setBreachAffectedCount] = useState('0');
  const [breachContainment, setBreachContainment] = useState('');

  // State licence compliance form state
  const [stateName, setStateName] = useState('Karnataka');
  const [city, setCity] = useState('Bengaluru');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('AGGREGATOR_LICENCE');
  const [licenceNumber, setLicenceNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('2028-12-31');
  const [status, setStatus] = useState('PENDING');

  async function load() {
    const [ovRes, recRes] = await Promise.all([
      adminFetch<ComplianceOverview>('/admin/india-compliance/overview'),
      adminFetch<{ records: Array<Record<string, unknown>> }>('/admin/compliance'),
    ]);
    setOverview(ovRes);
    setRecords(recRes.records);
  }

  useEffect(() => {
    load().catch(() => {});
  }, []);

  async function processRequest(
    id: string,
    nextStatus: 'IN_PROGRESS' | 'FULFILLED' | 'REJECTED',
  ) {
    const notes =
      nextStatus === 'FULFILLED'
        ? 'Verified & fulfilled via Admin Privacy Centre; statutory ledgers preserved.'
        : nextStatus === 'IN_PROGRESS'
          ? 'Under compliance review.'
          : 'Rejected after verification check.';
    await adminFetch(`/admin/india-compliance/requests/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus, resolutionNotes: notes }),
    });
    await load();
  }

  async function createBreach(e: React.FormEvent) {
    e.preventDefault();
    await adminFetch('/admin/india-compliance/breaches', {
      method: 'POST',
      body: JSON.stringify({
        title: breachTitle,
        severity: breachSeverity,
        affectedCategories: ['PERSONAL_DATA', 'SESSION_LOGS'],
        affectedUserCount: Number(breachAffectedCount) || 0,
        containmentActions: breachContainment || 'Initial containment initiated.',
      }),
    });
    setBreachTitle('');
    setBreachContainment('');
    await load();
  }

  async function escalateBreach(
    id: string,
    payload: Record<string, unknown>,
  ) {
    await adminFetch(`/admin/india-compliance/breaches/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    await load();
  }

  async function runNtpCheck() {
    setNtpLoading(true);
    try {
      await adminFetch('/admin/india-compliance/ntp-verify', {
        method: 'POST',
      });
      await load();
    } finally {
      setNtpLoading(false);
    }
  }

  async function runRetentionSweep() {
    await adminFetch('/admin/india-compliance/retention/run', {
      method: 'POST',
    });
    await load();
  }

  async function resolveFinding(id: string) {
    await adminFetch(`/admin/india-compliance/findings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'RESOLVED' }),
    });
    await load();
  }

  async function addRecord(e: React.FormEvent) {
    e.preventDefault();
    await adminFetch('/admin/compliance', {
      method: 'POST',
      body: JSON.stringify({
        state: stateName,
        city,
        title,
        category,
        licenceNumber,
        expiryDate,
        status,
      }),
    });
    setTitle('');
    setLicenceNumber('');
    await load();
  }

  const s = overview?.summary;

  return (
    <AdminShell title="India Data Protection (DPDP 2023/2025) & CERT-In Compliance">
      <div className="space-y-6">
        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="rids-card p-4 border border-rids-blue/30">
            <p className="text-[11px] text-rids-softWhite/60 uppercase tracking-wider">
              Open Privacy Requests
            </p>
            <p className="text-2xl font-extrabold text-rids-blue mt-1">
              {s?.openPrivacyRequests ?? 0}
            </p>
            <p className="text-[11px] text-rids-softWhite/50 mt-1">
              Pending Deletions: {s?.pendingDeletionRequests ?? 0}
            </p>
          </div>
          <div className="rids-card p-4 border border-rids-crimson/40">
            <p className="text-[11px] text-rids-softWhite/60 uppercase tracking-wider">
              Open Breach Incidents
            </p>
            <p className="text-2xl font-extrabold text-rids-crimson mt-1">
              {s?.openBreachIncidents ?? 0}
            </p>
            <p className="text-[11px] text-rids-softWhite/50 mt-1">
              CERT-In 6h / DPB 72h SLA
            </p>
          </div>
          <div className="rids-card p-4 border border-rids-blue/25">
            <p className="text-[11px] text-rids-softWhite/60 uppercase tracking-wider">
              CERT-In ICT Logs
            </p>
            <p className="text-2xl font-extrabold text-rids-softWhite mt-1">
              {s?.certInIctRetentionDays ?? 180} Days
            </p>
            <p className="text-[11px] text-rids-softWhite/50 mt-1">
              Indian Jurisdiction Retention
            </p>
          </div>
          <div className="rids-card p-4 border border-rids-blue/25">
            <p className="text-[11px] text-rids-softWhite/60 uppercase tracking-wider">
              DPDP Rule 6 Sec Logs
            </p>
            <p className="text-2xl font-extrabold text-rids-softWhite mt-1">
              {s?.dpdpRule6SecurityLogDays ?? 365} Days
            </p>
            <p className="text-[11px] text-rids-softWhite/50 mt-1">
              1-Year Security Log Policy
            </p>
          </div>
          <div className="rids-card p-4 border border-rids-glassBorder">
            <p className="text-[11px] text-rids-softWhite/60 uppercase tracking-wider">
              DPO & CERT-In PoC
            </p>
            <p className="text-xs font-bold text-rids-blue mt-1 truncate">
              {overview?.privacyContact?.dpoEmail ?? 'privacy@rids.in'}
            </p>
            <p className="text-[11px] text-rids-softWhite/60 mt-1 truncate">
              CERT-In: {overview?.privacyContact?.certInPocEmail ?? 'certin-poc@rids.in'}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['privacy', 'DPDP Privacy Requests & Consents'],
              ['breaches', 'Data Breaches & CERT-In (6h / 72h)'],
              ['retention', 'Retention, Processors & NTP'],
              ['audit', 'Security Audit, Encryption & Evidence'],
              ['legal', 'Legal Docs, Register & Children'],
              ['licences', 'City & Aggregator Licences'],
            ] as Array<[TabKey, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition border ${
                tab === key
                  ? 'bg-rids-blue/20 text-rids-blue border-rids-blue shadow-[0_0_18px_rgba(0,194,255,0.22)]'
                  : 'bg-white/[0.04] text-rids-softWhite/70 border-rids-glassBorder hover:text-rids-softWhite'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'privacy' && (
          <div className="space-y-6">
            <div className="rids-card p-4 border border-rids-blue/20">
              <h3 className="text-sm font-bold text-rids-softWhite mb-3">
                Consent Grant vs Withdrawal Metrics
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                {(overview?.consentStats ?? []).map((cs) => (
                  <div
                    key={String(cs.purpose_code)}
                    className="p-3 rounded-xl bg-white/[0.03] border border-rids-glassBorder"
                  >
                    <p className="text-xs font-bold text-rids-blue">
                      {String(cs.purpose_code)}
                    </p>
                    <p className="text-xs text-rids-softWhite/75 mt-1">
                      Granted: {String(cs.granted_count ?? 0)} | Withdrawn:{' '}
                      <span className="text-rids-crimson font-bold">
                        {String(cs.withdrawn_count ?? 0)}
                      </span>
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <DataTable
              rows={overview?.requests ?? []}
              columns={[
                { key: 'id', header: 'Req ID', render: (r) => String(r.id).slice(0, 12) },
                {
                  key: 'sub',
                  header: 'Subject',
                  render: (r) => `${String(r.subject_type)} (${String(r.subject_id).slice(0, 8)})`,
                },
                {
                  key: 'type',
                  header: 'DPDP Right',
                  render: (r) => <StatusBadge status={String(r.request_type)} />,
                },
                { key: 'det', header: 'Details', render: (r) => String(r.details) },
                {
                  key: 'st',
                  header: 'Status',
                  render: (r) => <StatusBadge status={String(r.status)} />,
                },
                {
                  key: 'act',
                  header: 'Admin Action',
                  render: (r) =>
                    String(r.status) !== 'FULFILLED' ? (
                      <div className="flex gap-2">
                        <button
                          onClick={() => processRequest(String(r.id), 'FULFILLED')}
                          className="px-2.5 py-1 rounded-lg bg-rids-blue/20 text-rids-blue border border-rids-blue/40 text-[11px] font-bold"
                        >
                          Fulfill
                        </button>
                        <button
                          onClick={() => processRequest(String(r.id), 'REJECTED')}
                          className="px-2.5 py-1 rounded-lg bg-rids-crimson/20 text-rids-softWhite border border-rids-crimson/50 text-[11px] font-bold"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-rids-softWhite/60">Processed</span>
                    ),
                },
              ]}
            />
          </div>
        )}

        {tab === 'breaches' && (
          <div className="space-y-6">
            <form
              onSubmit={createBreach}
              className="rids-card p-5 grid grid-cols-1 md:grid-cols-5 gap-3 items-end border border-rids-crimson/35"
            >
              <input
                required
                placeholder="Breach / Cyber Incident Title"
                value={breachTitle}
                onChange={(e) => setBreachTitle(e.target.value)}
                className="rids-input px-3 py-2 text-xs md:col-span-2"
              />
              <select
                value={breachSeverity}
                onChange={(e) => setBreachSeverity(e.target.value)}
                className="rids-input px-3 py-2 text-xs"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
              <input
                type="number"
                min="0"
                placeholder="Affected Users"
                value={breachAffectedCount}
                onChange={(e) => setBreachAffectedCount(e.target.value)}
                className="rids-input px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="py-2.5 px-4 rounded-xl bg-rids-crimson text-white font-bold text-xs shadow-[0_0_18px_rgba(225,29,58,0.4)]"
              >
                Log Breach & Start Timers
              </button>
              <input
                placeholder="Immediate Containment Actions Taken"
                value={breachContainment}
                onChange={(e) => setBreachContainment(e.target.value)}
                className="rids-input px-3 py-2 text-xs md:col-span-5"
              />
            </form>

            <DataTable
              rows={overview?.breaches ?? []}
              columns={[
                { key: 'title', header: 'Incident', render: (r) => String(r.title) },
                {
                  key: 'sev',
                  header: 'Severity',
                  render: (r) => <StatusBadge status={String(r.severity)} />,
                },
                {
                  key: 'sla',
                  header: 'CERT-In 6h / DPB 72h',
                  render: (r) => (
                    <div className="text-[11px] space-y-0.5">
                      <div>CERT-In: {String(r.cert_in_deadline_at).slice(0, 16)}</div>
                      <div>DPB 72h: {String(r.dpb_72h_deadline_at).slice(0, 16)}</div>
                    </div>
                  ),
                },
                {
                  key: 'st',
                  header: 'Status',
                  render: (r) => <StatusBadge status={String(r.status)} />,
                },
                {
                  key: 'actions',
                  header: 'Statutory Workflow',
                  render: (r) => (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        onClick={() =>
                          escalateBreach(String(r.id), {
                            status: 'CERTIN_REPORTED',
                            markCertInReported: true,
                            certInRef: `CERTIN-${String(r.id).slice(4, 10).toUpperCase()}`,
                          })
                        }
                        className="px-2 py-1 rounded bg-rids-blue/20 text-rids-blue border border-rids-blue/40 text-[10px] font-bold"
                      >
                        Mark CERT-In Reported
                      </button>
                      <button
                        onClick={() =>
                          escalateBreach(String(r.id), {
                            markDpbInitialNotified: true,
                            markAffectedUsersNotified: true,
                            status: 'RESOLVED',
                            correctiveMeasures: 'Remediation verified & closed.',
                          })
                        }
                        className="px-2 py-1 rounded bg-white/[0.08] text-rids-softWhite border border-rids-glassBorder text-[10px] font-bold"
                      >
                        Notify DPB & Users
                      </button>
                    </div>
                  ),
                },
              ]}
            />
          </div>
        )}

        {tab === 'retention' && (
          <div className="space-y-6">
            <div className="rids-card p-4 flex flex-wrap items-center justify-between gap-4 border border-rids-blue/30">
              <div>
                <h3 className="text-sm font-bold text-rids-softWhite">
                  CERT-In NTP Time Sync (NIC / NPL Verification)
                </h3>
                <p className="text-xs text-rids-softWhite/60 mt-0.5">
                  Latest Check:{' '}
                  {overview?.ntpChecks?.[0]
                    ? `${String(overview.ntpChecks[0].ntp_server)} • ${String(overview.ntpChecks[0].status)} (${String(overview.ntpChecks[0].offset_ms)} ms)`
                    : 'Not run yet'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  disabled={ntpLoading}
                  onClick={runNtpCheck}
                  className="px-4 py-2 rounded-xl rids-btn-primary text-xs"
                >
                  {ntpLoading ? 'Checking NIC/NPL NTP...' : 'Verify NTP Sync'}
                </button>
                <button
                  onClick={runRetentionSweep}
                  className="px-4 py-2 rounded-xl bg-white/[0.08] text-rids-softWhite border border-rids-blue/40 text-xs font-bold"
                >
                  Run Retention Sweep
                </button>
              </div>
            </div>

            {(overview?.retentionJobRuns ?? []).length > 0 && (
              <DataTable
                rows={overview?.retentionJobRuns ?? []}
                columns={[
                  { key: 'id', header: 'Sweep ID', render: (r) => String(r.id).slice(0, 12) },
                  { key: 'otp', header: 'OTP Purged', render: (r) => String(r.expired_otp_deleted) },
                  { key: 'sess', header: 'Sessions Purged', render: (r) => String(r.expired_sessions_deleted) },
                  { key: 'gps', header: 'GPS Anonymized', render: (r) => String(r.gps_anonymized) },
                  { key: 'hold', header: 'Tax Holds Kept', render: (r) => String(r.legal_holds_preserved) },
                  { key: 'at', header: 'Executed At', render: (r) => String(r.executed_at).slice(0, 19) },
                ]}
              />
            )}

            <DataTable
              rows={overview?.retentionSchedule ?? []}
              columns={[
                { key: 'cat', header: 'Domain', render: (r) => String(r.domain_name) },
                { key: 'days', header: 'Retention', render: (r) => `${String(r.retention_days)} days` },
                { key: 'basis', header: 'Legal Basis', render: (r) => String(r.legal_basis) },
                { key: 'disp', header: 'Disposal / Security', render: (r) => String(r.disposal_method) },
                {
                  key: 'hold',
                  header: 'Statutory Hold',
                  render: (r) =>
                    Number(r.legal_hold_prevents_early_erasure) === 1
                      ? 'Preserved under Law'
                      : 'Erasable on Request',
                },
              ]}
            />

            <DataTable
              rows={overview?.processors ?? []}
              columns={[
                { key: 'v', header: 'Third-Party Processor', render: (r) => String(r.vendor_name) },
                { key: 'p', header: 'Purpose', render: (r) => String(r.service_purpose) },
                { key: 'reg', header: 'Region', render: (r) => String(r.processing_region) },
                { key: 'dpa', header: 'DPA Status', render: (r) => <StatusBadge status={String(r.dpa_status)} /> },
                { key: 'sec', header: 'Security Review', render: (r) => <StatusBadge status={String(r.security_review_status)} /> },
              ]}
            />
          </div>
        )}

        {tab === 'audit' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rids-card p-4 border border-rids-blue/30">
                <p className="text-xs font-bold text-rids-blue">Encryption & Key Management</p>
                <p className="text-xs text-rids-softWhite/80 mt-1">
                  {overview?.encryptionAndBackupStatus?.fieldEncryption}
                </p>
                <p className="text-[11px] text-rids-softWhite/55 mt-1">
                  {overview?.encryptionAndBackupStatus?.transportEncryption}
                </p>
              </div>
              <div className="rids-card p-4 border border-rids-blue/30">
                <p className="text-xs font-bold text-rids-blue">MongoDB Clusters & Backup</p>
                <p className="text-xs text-rids-softWhite/80 mt-1">
                  Cluster 1 (User/Captain):{' '}
                  {overview?.encryptionAndBackupStatus?.cluster1PrimaryDbConfigured ? 'Configured' : 'Unset'}
                  {' | '}Cluster 2 (Security):{' '}
                  {overview?.encryptionAndBackupStatus?.cluster2SecurityDbConfigured ? 'Live' : 'Unset'}
                </p>
                <p className="text-[11px] text-rids-softWhite/55 mt-1">
                  {overview?.encryptionAndBackupStatus?.backupPolicy}
                </p>
              </div>
              <div className="rids-card p-4 border border-rids-crimson/40">
                <p className="text-xs font-bold text-rids-crimson">Open Critical / High Findings</p>
                <p className="text-2xl font-extrabold text-rids-softWhite mt-1">
                  {s?.openCriticalHighFindings ?? 0}
                </p>
                <p className="text-[11px] text-rids-softWhite/60 mt-1">
                  Observed baseline scan — resolve before production
                </p>
              </div>
            </div>

            <DataTable
              rows={overview?.auditFindings ?? []}
              columns={[
                { key: 'id', header: 'Finding', render: (r) => String(r.id) },
                { key: 'sev', header: 'Severity', render: (r) => <StatusBadge status={String(r.severity)} /> },
                { key: 'comp', header: 'Component', render: (r) => String(r.component) },
                { key: 'obs', header: 'Observation', render: (r) => String(r.observation) },
                { key: 'st', header: 'Status', render: (r) => <StatusBadge status={String(r.status)} /> },
                {
                  key: 'act',
                  header: 'Action',
                  render: (r) =>
                    String(r.status) !== 'RESOLVED' ? (
                      <button
                        onClick={() => resolveFinding(String(r.id))}
                        className="px-2.5 py-1 rounded-lg bg-rids-blue/20 text-rids-blue border border-rids-blue/40 text-[11px] font-bold"
                      >
                        Mark Mitigated
                      </button>
                    ) : (
                      <span className="text-[11px] text-rids-softWhite/60">Closed</span>
                    ),
                },
              ]}
            />

            <DataTable
              rows={overview?.evidenceRegister ?? []}
              columns={[
                { key: 'id', header: 'Ev ID', render: (r) => String(r.id) },
                { key: 'req', header: 'Requirement', render: (r) => String(r.requirement) },
                { key: 'ref', header: 'Legal Ref', render: (r) => String(r.legal_reference) },
                { key: 'ev', header: 'Test Evidence', render: (r) => String(r.test_evidence) },
                { key: 'st', header: 'Review Status', render: (r) => <StatusBadge status={String(r.review_status)} /> },
              ]}
            />
          </div>
        )}

        {tab === 'legal' && (
          <div className="space-y-6">
            <div className="rids-card p-4 border border-rids-crimson/40 text-xs text-rids-softWhite/85">
              Important Legal Notice: Technical controls and testing evidence do not constitute government certification or legal sign-off. All phased DPDP Rules commencement dates and state aggregator rules require qualified Indian counsel sign-off prior to launch.
            </div>
            <DataTable
              rows={overview?.documents ?? []}
              columns={[
                { key: 'code', header: 'Doc ID', render: (r) => String(r.doc_code) },
                { key: 'title', header: 'Document', render: (r) => String(r.title) },
                { key: 'ver', header: 'Version', render: (r) => String(r.version) },
                { key: 'dept', header: 'Department', render: (r) => String(r.responsible_dept) },
                { key: 'st', header: 'Approval', render: (r) => <StatusBadge status={String(r.approval_status)} /> },
              ]}
            />
            <DataTable
              rows={overview?.legalRegister ?? []}
              columns={[
                { key: 'law', header: 'Law / Rule', render: (r) => String(r.law_name) },
                { key: 'sec', header: 'Section / Rule', render: (r) => String(r.section_or_rule) },
                { key: 'com', header: 'Commencement', render: (r) => String(r.commencement_date) },
                { key: 'sys', header: 'System', render: (r) => String(r.applicable_system) },
                { key: 'off', header: 'Owner', render: (r) => String(r.responsible_officer) },
                { key: 'st', header: 'Status', render: (r) => <StatusBadge status={String(r.implementation_status)} /> },
              ]}
            />
            <DataTable
              rows={overview?.childConsents ?? []}
              columns={[
                { key: 'sub', header: 'User ID', render: (r) => String(r.subject_id) },
                { key: 'age', header: 'Age', render: (r) => String(r.declared_age) },
                { key: 'g', header: 'Guardian', render: (r) => String(r.guardian_name ?? 'N/A (Adult)') },
                { key: 'st', header: 'Consent Status', render: (r) => <StatusBadge status={String(r.verifiable_consent_status)} /> },
              ]}
            />
          </div>
        )}

        {tab === 'licences' && (
          <div className="space-y-6">
            <form
              onSubmit={addRecord}
              className="rids-card p-5 grid grid-cols-2 md:grid-cols-4 gap-3 items-end"
            >
              <input
                required
                placeholder="State"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="rids-input px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="rids-input px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Compliance Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rids-input px-3 py-2 text-xs"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rids-input px-3 py-2 text-xs"
              >
                <option value="AGGREGATOR_LICENCE">Aggregator Licence</option>
                <option value="INSURANCE">Insurance Compliance</option>
                <option value="SAFETY_TRAINING">Driver Safety Training</option>
                <option value="GRIEVANCE">Grievance Redressal</option>
              </select>
              <input
                placeholder="Licence / Ref Number"
                value={licenceNumber}
                onChange={(e) => setLicenceNumber(e.target.value)}
                className="rids-input px-3 py-2 text-xs"
              />
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="rids-input px-3 py-2 text-xs"
              />
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="rids-input px-3 py-2 text-xs"
              >
                <option value="NOT_STARTED">NOT STARTED</option>
                <option value="PENDING">PENDING</option>
                <option value="UNDER_REVIEW">UNDER REVIEW</option>
                <option value="APPROVED">APPROVED</option>
                <option value="EXPIRING">EXPIRING</option>
                <option value="EXPIRED">EXPIRED</option>
              </select>
              <button type="submit" className="py-2.5 rids-btn-primary text-xs">
                Add Compliance Record
              </button>
            </form>

            <DataTable
              rows={records}
              columns={[
                { key: 'title', header: 'Title', render: (r) => String(r.title) },
                {
                  key: 'jur',
                  header: 'Jurisdiction',
                  render: (r) => `${String(r.city)}, ${String(r.state)}`,
                },
                { key: 'cat', header: 'Category', render: (r) => String(r.category) },
                {
                  key: 'lic',
                  header: 'Licence Ref',
                  render: (r) => String(r.licence_number ?? '-'),
                },
                {
                  key: 'exp',
                  header: 'Expiry',
                  render: (r) => String(r.expiry_date ?? '-'),
                },
                {
                  key: 'st',
                  header: 'Status',
                  render: (r) => <StatusBadge status={String(r.status)} />,
                },
              ]}
            />
          </div>
        )}
      </div>
    </AdminShell>
  );
}
