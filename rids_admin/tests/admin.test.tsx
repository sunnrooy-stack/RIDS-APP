import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { hasPermission, hasAnyPermission } from '@/lib/permissions/rbac';
import { formatINR } from '@/lib/utils/format';
import { StatusBadge } from '@/components/widgets/StatusBadge';
import { KpiCard } from '@/components/widgets/KpiCard';
import { AdminSidebar } from '@/components/sidebar/AdminSidebar';
import AdminLoginPage from '@/app/login/page';
import type { AdminUserSession } from '@/types/admin';

const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => '/dashboard',
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const superAdmin: AdminUserSession = {
  id: 'adm-1',
  email: 'superadmin@rids.in',
  fullName: 'RIDS Super Admin',
  role: 'SUPER_ADMIN',
  permissions: ['*'],
  assignedCity: null,
  mfaEnabled: true,
};

const financeAdmin: AdminUserSession = {
  id: 'adm-fin',
  email: 'finance@rids.in',
  fullName: 'Finance Manager',
  role: 'FINANCE_MANAGER',
  permissions: [
    'dashboard:read',
    'finance:read',
    'finance:write',
    'payouts:read',
    'payouts:approve',
    'reports:read',
  ],
  assignedCity: null,
  mfaEnabled: false,
};

describe('RIDS Admin Panel RBAC & Formatting', () => {
  it('enforces wildcard for SUPER_ADMIN and scoped permissions for other roles', () => {
    expect(hasPermission(null, 'dashboard:read')).toBe(false);
    expect(hasPermission(superAdmin, 'admins:manage')).toBe(true);
    expect(hasPermission(financeAdmin, 'finance:read')).toBe(true);
    expect(hasPermission(financeAdmin, 'admins:manage')).toBe(false);
    expect(
      hasAnyPermission(financeAdmin, ['cities:write', 'payouts:approve']),
    ).toBe(true);
  });

  it('formats Indian Rupees accurately', () => {
    expect(formatINR(570)).toBe('₹570');
    expect(formatINR(570000)).toBe('₹5,70,000');
  });
});

describe('RIDS Admin UI Components', () => {
  it('renders StatusBadge and KpiCard cleanly', () => {
    render(
      <div>
        <StatusBadge status="AWAITING_SECOND_APPROVAL" />
        <KpiCard
          title="Subscription Revenue"
          value="₹5,70,000"
          subtitle="1,000 Monthly Pro drivers"
          accent="blue"
        />
      </div>,
    );
    expect(screen.getByText('AWAITING SECOND APPROVAL')).toBeInTheDocument();
    expect(screen.getByText('Subscription Revenue')).toBeInTheDocument();
    expect(screen.getByText('₹5,70,000')).toBeInTheDocument();
    expect(screen.getByText('1,000 Monthly Pro drivers')).toBeInTheDocument();
  });

  it('filters sidebar navigation strictly by admin permissions', () => {
    const { rerender } = render(
      <AdminSidebar
        admin={financeAdmin}
        collapsed={false}
        onToggle={() => {}}
      />,
    );
    expect(screen.getByText('Payments')).toBeInTheDocument();
    expect(screen.getByText('Payouts')).toBeInTheDocument();
    expect(screen.queryByText('Admin & Security')).not.toBeInTheDocument();
    expect(screen.queryByText('Cities & Areas')).not.toBeInTheDocument();

    rerender(
      <AdminSidebar admin={superAdmin} collapsed={false} onToggle={() => {}} />,
    );
    expect(screen.getByText('Admin & Security')).toBeInTheDocument();
    expect(screen.getByText('Cities & Areas')).toBeInTheDocument();
  });
});

describe('AdminLoginPage Authentication & MFA Flow', () => {
  beforeEach(() => {
    replaceMock.mockReset();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handles MFA challenge and saves verified session before redirecting', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            mfaRequired: true,
            mfaToken: 'tmp-mfa-token-123',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accessToken: 'jwt-access-token',
            refreshToken: 'jwt-refresh-token',
            admin: superAdmin,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(<AdminLoginPage />);

    fireEvent.change(screen.getByPlaceholderText('superadmin@rids.in'), {
      target: { value: 'superadmin@rids.in' },
    });
    fireEvent.change(screen.getByPlaceholderText('••••••••••••'), {
      target: { value: 'RidsAdmin@2026!' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /Authorized Admin Sign In/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByText('Two-Factor Authentication Required'),
      ).toBeInTheDocument();
    });

    fireEvent.change(
      screen.getByPlaceholderText('6-digit Authenticator Code'),
      { target: { value: '123456' } },
    );
    fireEvent.click(
      screen.getByRole('button', { name: /Verify & Enter Console/i }),
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/dashboard');
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem('rids_admin_access_token')).toBe(
      'jwt-access-token',
    );
  });
});
