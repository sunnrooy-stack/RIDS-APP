'use client';

import React, { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layout/AdminShell';
import { DataTable } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { adminFetch } from '@/lib/api/client';

interface VehicleRow {
  driverId: string;
  driverName: string;
  workingCity: string;
  vehicleCategory: string;
  vehicleModel: string;
  vehicleColor: string;
  registrationNumber: string;
  capacity: number;
  verificationStatus: string;
  active: boolean;
}

export default function VehiclesPage() {
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);

  useEffect(() => {
    adminFetch<{ vehicles: VehicleRow[] }>('/admin/vehicles')
      .then((r) => setVehicles(r.vehicles))
      .catch(() => {});
  }, []);

  return (
    <AdminShell title="Vehicle Fleet Management">
      <DataTable
        rows={vehicles}
        columns={[
          {
            key: 'cat',
            header: 'Category',
            render: (v) => (
              <span className="font-bold text-rids-blue">
                {v.vehicleCategory}
              </span>
            ),
          },
          { key: 'model', header: 'Model', render: (v) => v.vehicleModel || '-' },
          {
            key: 'reg',
            header: 'Registration',
            render: (v) => (
              <span className="font-mono font-bold text-rids-softWhite">
                {v.registrationNumber || '-'}
              </span>
            ),
          },
          { key: 'color', header: 'Colour', render: (v) => v.vehicleColor || '-' },
          { key: 'cap', header: 'Capacity', render: (v) => `${v.capacity} Pax` },
          { key: 'driver', header: 'Assigned Captain', render: (v) => v.driverName },
          { key: 'city', header: 'City', render: (v) => v.workingCity },
          {
            key: 'status',
            header: 'Verification',
            render: (v) => <StatusBadge status={v.verificationStatus} />,
          },
        ]}
      />
    </AdminShell>
  );
}
