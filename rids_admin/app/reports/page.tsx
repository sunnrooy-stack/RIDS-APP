'use client';

import React, { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { KpiCard } from '@/components/widgets/KpiCard';
import { adminFetch } from '@/lib/api/client';
import { downloadTextFile, formatINR } from '@/lib/utils/format';

export default function ReportsPage() {
  const [reportType, setReportType] = useState('bookings');
  const [report, setReport] = useState<{
    summary: Record<string, number>;
    rows: Array<Record<string, unknown>>;
    generatedAt: string;
  } | null>(null);

  useEffect(() => {
    adminFetch<typeof report>(`/admin/reports?type=${reportType}`)
      .then(setReport)
      .catch(() => {});
  }, [reportType]);

  async function downloadCsv() {
    const csv = await adminFetch<string>(
      `/admin/reports/export?type=${reportType}`,
    );
    downloadTextFile(`rids-${reportType}-report.csv`, csv);
  }

  return (
    <AdminShell title="Reports & Analytics Export">
      <div className="space-y-6">
        <div className="rids-card p-4 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="rids-input px-3 py-2 text-xs"
            >
              <option value="bookings">Bookings & City Performance</option>
              <option value="revenue">Revenue & Payments</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={downloadCsv}
              className="flex items-center gap-2 px-4 py-2 rids-btn-primary text-xs"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button
              onClick={() => window.print()}
              className="flex items-center gap-2 px-4 py-2 rounded-xl border border-rids-blue/50 text-rids-blue font-bold text-xs hover:bg-rids-blue/15"
            >
              <Printer className="w-4 h-4" />
              Export PDF (Print)
            </button>
          </div>
        </div>

        {report && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <KpiCard
                title="Gross Booking Value"
                value={formatINR(report.summary.grossBookingValue)}
              />
              <KpiCard
                title="Platform Revenue"
                value={formatINR(report.summary.platformRevenue)}
                accent="blue"
              />
              <KpiCard
                title="Subscription Revenue"
                value={formatINR(report.summary.subscriptionRevenue)}
                accent="blue"
              />
              <KpiCard
                title="Refunds"
                value={formatINR(report.summary.refundAmount)}
                accent="crimson"
              />
            </div>

            <div className="rids-card p-5">
              <h3 className="text-sm font-bold text-rids-softWhite mb-2">
                Report Preview ({report.rows.length} rows)
              </h3>
              <pre className="text-xs text-rids-softWhite/85 bg-rids-secondary/90 p-4 rounded-xl overflow-auto max-h-96 border border-rids-glassBorder">
                {JSON.stringify(report.rows.slice(0, 20), null, 2)}
              </pre>
            </div>
          </>
        )}
      </div>
    </AdminShell>
  );
}
