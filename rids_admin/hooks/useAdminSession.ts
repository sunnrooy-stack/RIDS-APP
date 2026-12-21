'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getAdminSession } from '@/lib/auth/session';
import type { AdminUserSession } from '@/types/admin';

export function useAdminSession(requireAuth = true) {
  const router = useRouter();
  const [admin, setAdmin] = useState<AdminUserSession | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const session = getAdminSession();
    if (!session.accessToken || !session.admin) {
      if (requireAuth) {
        router.replace('/login');
      }
      setReady(true);
      return;
    }
    setAdmin(session.admin);
    setReady(true);
  }, [requireAuth, router]);

  return { admin, ready };
}
