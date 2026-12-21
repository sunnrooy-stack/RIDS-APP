'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getAdminSession } from '@/lib/auth/session';

export default function RootPage() {
  const router = useRouter();
  useEffect(() => {
    const { accessToken } = getAdminSession();
    router.replace(accessToken ? '/dashboard' : '/login');
  }, [router]);

  return (
    <div className="min-h-screen bg-rids-bg flex items-center justify-center">
      <div className="rids-card px-6 py-4 text-rids-blue text-sm font-semibold tracking-[0.2em]">
        LOADING RIDS ADMIN PANEL...
      </div>
    </div>
  );
}
