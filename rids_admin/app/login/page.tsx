'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, ShieldAlert, KeyRound } from 'lucide-react';
import { adminFetch, AdminApiError } from '@/lib/api/client';
import { saveAdminSession } from '@/lib/auth/session';
import type { AdminUserSession } from '@/types/admin';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await adminFetch<{
        mfaRequired?: boolean;
        mfaToken?: string;
        accessToken?: string;
        refreshToken?: string;
        admin?: AdminUserSession;
      }>('/admin/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      if (res.mfaRequired && res.mfaToken) {
        setMfaToken(res.mfaToken);
      } else if (res.accessToken && res.refreshToken && res.admin) {
        saveAdminSession(res.accessToken, res.refreshToken, res.admin);
        router.replace('/dashboard');
      }
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyMfa(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaToken) return;
    setError(null);
    setLoading(true);
    try {
      const res = await adminFetch<{
        accessToken: string;
        refreshToken: string;
        admin: AdminUserSession;
      }>('/admin/auth/verify-mfa', {
        method: 'POST',
        body: JSON.stringify({ mfaToken, code: mfaCode }),
      });
      saveAdminSession(res.accessToken, res.refreshToken, res.admin);
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof AdminApiError ? err.message : 'Invalid MFA code');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestReset() {
    setError(null);
    setInfoMsg(null);
    try {
      const res = await adminFetch<{
        message: string;
        sandboxResetToken?: string;
      }>('/admin/auth/request-password-reset', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setInfoMsg(
        res.sandboxResetToken
          ? `${res.message} (Dev token: ${res.sandboxResetToken})`
          : res.message,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await adminFetch('/admin/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, newPassword }),
      });
      setInfoMsg('Password reset successful. Please sign in.');
      setResetMode(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 relative overflow-hidden">
      <div className="pointer-events-none absolute top-1/4 left-1/4 w-80 h-80 rounded-full bg-rids-blue/15 blur-[120px]" />
      <div className="pointer-events-none absolute bottom-1/4 right-1/4 w-80 h-80 rounded-full bg-rids-crimson/15 blur-[120px]" />

      <div className="w-full max-w-md rids-card p-8 relative z-10 border-rids-blue/30">
        <div className="flex items-center gap-3.5 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-rids-secondary/90 border border-rids-blue/60 flex items-center justify-center shadow-[0_0_24px_rgba(0,194,255,0.28)]">
            <Lock className="w-5 h-5 text-rids-blue" />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-wider text-rids-softWhite">
              RIDS <span className="text-rids-blue">ADMIN PANEL</span>
            </h1>
            <p className="text-[11px] text-rids-softWhite/65 font-semibold tracking-wider">
              ONE DASHBOARD. COMPLETE COMPANY CONTROL.
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3.5 rounded-xl rids-card-crimson text-xs text-rids-softWhite flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 text-rids-crimson" />
            <span>{error}</span>
          </div>
        )}
        {infoMsg && (
          <div className="mb-4 p-3.5 rounded-xl bg-rids-blue/15 border border-rids-blue/40 text-xs text-rids-softWhite">
            {infoMsg}
          </div>
        )}

        {resetMode ? (
          <form onSubmit={handleConfirmReset} className="space-y-4">
            <h2 className="text-sm font-bold text-rids-softWhite">
              Reset Admin Password
            </h2>
            <input
              type="email"
              required
              placeholder="Admin email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rids-input px-4 py-3 text-sm"
            />
            <button
              type="button"
              onClick={handleRequestReset}
              className="w-full py-2.5 rounded-xl border border-rids-blue/50 bg-rids-blue/10 text-rids-blue text-xs font-bold hover:bg-rids-blue/20 transition-colors"
            >
              Generate Reset Token
            </button>
            <input
              type="text"
              required
              placeholder="Reset Token"
              value={resetToken}
              onChange={(e) => setResetToken(e.target.value)}
              className="w-full rids-input px-4 py-3 text-sm"
            />
            <input
              type="password"
              required
              placeholder="New Password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rids-input px-4 py-3 text-sm"
            />
            <button
              type="submit"
              className="w-full py-3 rids-btn-primary text-sm"
            >
              Confirm Password Reset
            </button>
            <button
              type="button"
              onClick={() => setResetMode(false)}
              className="w-full text-xs text-rids-softWhite/60 hover:text-rids-blue"
            >
              Back to Login
            </button>
          </form>
        ) : mfaToken ? (
          <form onSubmit={handleVerifyMfa} className="space-y-4">
            <div className="flex items-center gap-2 text-rids-blue text-sm font-bold">
              <KeyRound className="w-4 h-4" />
              <span>Two-Factor Authentication Required</span>
            </div>
            <input
              type="text"
              maxLength={6}
              required
              placeholder="6-digit Authenticator Code"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              className="w-full rids-input px-4 py-3 text-center text-xl tracking-[0.4em]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rids-btn-primary text-sm"
            >
              {loading ? 'Verifying...' : 'Verify & Enter Console'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-rids-softWhite/75 mb-1.5">
                Authorized Admin Email
              </label>
              <input
                type="email"
                required
                placeholder="superadmin@rids.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rids-input px-4 py-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-rids-softWhite/75 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rids-input px-4 py-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rids-btn-primary text-sm"
            >
              {loading ? 'Signing In...' : 'Authorized Admin Sign In'}
            </button>
            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-rids-softWhite/50">
                Restricted enterprise access only
              </span>
              <button
                type="button"
                onClick={() => setResetMode(true)}
                className="text-xs text-rids-crimson hover:underline font-semibold"
              >
                Reset password
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
