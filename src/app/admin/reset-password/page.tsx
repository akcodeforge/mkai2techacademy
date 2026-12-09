'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Shield, KeyRound, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';
import {
  ADMIN_PASSWORD_MIN_LENGTH,
  BCRYPT_MAX_UTF8_BYTES,
  validateNewAdminPassword,
} from '@/lib/auth/passwordPolicy';

export default function AdminResetPasswordPage() {
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError(null);
    const cleanToken = token.trim();
    if (!cleanToken) {
      setError('One-time password reset token is required.');
      return;
    }

    const validation = validateNewAdminPassword({
      newPassword,
      confirmNewPassword,
    });

    if (!validation.valid) {
      setError(validation.error || 'New password does not satisfy policy.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/admin/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: cleanToken,
          newPassword,
          confirmNewPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to redeem password reset token.');
        return;
      }

      setToken('');
      setNewPassword('');
      setConfirmNewPassword('');
      setCompletedMessage(
        data.message ||
          'Administrator password updated. Proceed to /admin/login to sign in and complete 2FA.'
      );
    } catch {
      setError('Network error while completing password reset. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl space-y-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black text-lg">
              M²
            </div>
            <div>
              <h1 className="text-lg font-black text-white leading-tight">M KAI² TECH ACADEMY</h1>
              <p className="text-[11px] text-amber-400 font-semibold uppercase tracking-wider">
                Batch Admin Password Reset
              </p>
            </div>
          </div>
          <Shield className="w-5 h-5 text-amber-400" />
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {completedMessage ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              <span>{completedMessage}</span>
            </div>
            <Link
              href="/admin/login"
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition flex items-center justify-center"
            >
              Proceed to Admin Login &amp; 2FA
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs text-slate-400 leading-relaxed">
              Enter the single-use reset token issued by your Super Administrator and choose a new
              password ({ADMIN_PASSWORD_MIN_LENGTH}–{BCRYPT_MAX_UTF8_BYTES} characters/bytes). Normal
              login and 2FA verification will be required afterward.
            </p>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                One-Time Reset Token
              </label>
              <input
                type="password"
                required
                autoComplete="off"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                disabled={submitting}
                placeholder="Paste one-time reset token"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-amber-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">New Password</label>
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={ADMIN_PASSWORD_MIN_LENGTH}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={submitting}
                placeholder="At least 12 characters"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500 disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={ADMIN_PASSWORD_MIN_LENGTH}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                disabled={submitting}
                placeholder="Re-enter new password"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500 disabled:opacity-60"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              <span>{submitting ? 'Updating Password...' : 'Set New Password'}</span>
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <Link
            href="/admin/login"
            className="hover:text-amber-400 flex items-center gap-1 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Admin Login</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
