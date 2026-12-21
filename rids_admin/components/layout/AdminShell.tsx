'use client';

import React, { useState } from 'react';
import { AdminNavbar } from '@/components/navbar/AdminNavbar';
import { AdminSidebar } from '@/components/sidebar/AdminSidebar';
import { useAdminSession } from '@/hooks/useAdminSession';

export function AdminShell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { admin, ready } = useAdminSession(true);
  const [collapsed, setCollapsed] = useState(false);

  if (!ready || !admin) {
    return (
      <div className="min-h-screen bg-rids-bg flex items-center justify-center">
        <div className="rids-card px-6 py-4 text-rids-blue text-sm font-bold tracking-[0.2em]">
          VERIFYING ADMIN SESSION...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-rids-softWhite flex">
      <AdminSidebar
        admin={admin}
        collapsed={collapsed}
        onToggle={() => setCollapsed((c) => !c)}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <AdminNavbar admin={admin} title={title} />
        <main className="flex-1 p-6 overflow-x-hidden">{children}</main>
      </div>
    </div>
  );
}
