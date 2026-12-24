'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Shield, Lock, KeyRound, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';

type LoginStep = 'CREDENTIALS' | '2FA_SETUP' | '2FA_CHALLENGE' | 'RECOVERY_CODES_DISPLAY';

function AdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requires2faFromOAuth = searchParams.get('requires2fa') === 'true';

  const [step, setStep] = useState<LoginStep>('CREDENTIALS');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [tempToken, setTempToken] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [manualSecret, setManualSecret] = useState('');
  const [twoFactorMethod, setTwoFactorMethod] = useState('AUTHENTICATOR_APP');
  const [otpCode, setOtpCode] = useState('');
  const [isRecoveryCode, setIsRecoveryCode] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function checkExistingAdminSession() {
      try {
        const superRes = await fetch('/api/admin/super/settings', { cache: 'no-store' });
        if (!active) return;
        if (superRes.ok) {
          router.replace('/admin/analytics');
          return;
        }
        if (superRes.status === 403) {
          const batchRes = await fetch('/api/admin/batch/analytics', { cache: 'no-store' });
          if (!active) return;
          if (batchRes.ok) {
            router.replace('/admin/my-batches');
          }
        }
      } catch {
        // Stay on login page
      }
    }
    checkExistingAdminSession();
    return () => {
      active = false;
    };
  }, [router]);

  const handleCredentialsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Administrator email and password are required.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid administrator credentials.');
        return;
      }

      if (data.emailOtpUnavailable || !res.ok) {
        setError(data.error || 'Invalid administrator credentials.');
        return;
      }

      if (data.requiresTwoFactorSetup && data.setupToken) {
        setTempToken(data.setupToken);
        setQrCode(data.qrCode || '');
        setManualSecret(data.secret || '');
        setOtpCode('');
        setStep('2FA_SETUP');
        return;
      }

      if (
        data.requiresTwoFactorVerification &&
        typeof data.challengeToken === 'string' &&
        data.challengeToken.length > 0
      ) {
        setTempToken(data.challengeToken);
        setTwoFactorMethod(data.method || 'AUTHENTICATOR_APP');
        setOtpCode('');
        setIsRecoveryCode(false);
        setStep('2FA_CHALLENGE');
        return;
      }

      setError('Unexpected authentication response from server.');
    } catch {
      setError('Network error while authenticating. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanCode = otpCode.trim();
    if (!cleanCode) {
      setError('Verification code is required.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/admin/2fa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: tempToken,
          code: cleanCode,
          isRecoveryCode: step === '2FA_CHALLENGE' ? isRecoveryCode : false,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Invalid verification code.');
        return;
      }

      if (Array.isArray(data.backupRecoveryCodes) && data.backupRecoveryCodes.length > 0) {
        setBackupCodes(data.backupRecoveryCodes);
        setStep('RECOVERY_CODES_DISPLAY');
        return;
      }

      router.replace(data.user?.role === 'BATCH_ADMIN' ? '/admin/my-batches' : '/admin/analytics');
    } catch {
      setError('Network error during 2FA verification.');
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
                Admin Governance &amp; 2FA Portal
              </p>
            </div>
          </div>
          <Shield className="w-5 h-5 text-amber-400" />
        </div>

        {requires2faFromOAuth && step === 'CREDENTIALS' && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
            Google sign-in verified your primary email, but Administrator access strictly requires completing password and Two-Factor Authentication below.
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2.5 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {step === 'CREDENTIALS' && (
          <form onSubmit={handleCredentialsSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">Administrator Email</label>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@mkai2techacademy.com"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">Password</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>{submitting ? 'Verifying Credentials...' : 'Continue to 2FA Verification'}</span>
            </button>

            <div className="text-center pt-1">
              <Link
                href="/admin/reset-password"
                className="text-xs text-slate-400 hover:text-amber-400 transition-colors"
              >
                Have a one-time password reset token? Redeem reset token &rarr;
              </Link>
            </div>
          </form>
        )}

        {step === '2FA_SETUP' && (
          <form onSubmit={handleTwoFactorSubmit} className="space-y-4">
            <div className="space-y-2 text-center">
              <p className="text-xs font-bold text-amber-400 uppercase tracking-wider">Mandatory First-Time 2FA Setup</p>
              <p className="text-xs text-slate-400">
                Scan this QR code with your Authenticator app (Google Authenticator / Authy), then enter the 6-digit code.
              </p>
              {qrCode && (
                <div className="inline-block bg-white p-2.5 rounded-xl mt-1">
                  <img src={qrCode} alt="Admin 2FA QR Code" className="w-40 h-40" />
                </div>
              )}
              {manualSecret && (
                <p className="text-[11px] font-mono text-slate-400 break-all bg-slate-950 p-2 rounded-lg border border-slate-800">
                  Secret: {manualSecret}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">6-Digit Authenticator Code</label>
              <input
                type="text"
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono text-center tracking-widest focus:outline-none focus:border-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition"
            >
              {submitting ? 'Activating 2FA...' : 'Verify & Activate 2FA'}
            </button>
          </form>
        )}

        {step === '2FA_CHALLENGE' && Boolean(tempToken) && (
          <form onSubmit={handleTwoFactorSubmit} className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                <span>Two-Factor Verification Required</span>
              </p>
              <p className="text-xs text-slate-400">
                {isRecoveryCode
                  ? 'Enter one of your single-use backup recovery codes (e.g. ABCD-1234).'
                  : twoFactorMethod === 'EMAIL_OTP'
                  ? 'Enter the 6-digit verification code delivered to your admin email.'
                  : 'Enter the 6-digit code from your Authenticator app.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                {isRecoveryCode ? 'Backup Recovery Code' : '6-Digit Verification Code'}
              </label>
              <input
                type="text"
                required
                autoFocus
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder={isRecoveryCode ? 'XXXX-XXXX' : '123456'}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono text-center tracking-widest focus:outline-none focus:border-amber-500"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setIsRecoveryCode(!isRecoveryCode);
                setOtpCode('');
                setError(null);
              }}
              className="text-xs text-amber-400 hover:underline font-semibold"
            >
              {isRecoveryCode ? 'Use Authenticator / OTP code instead' : 'Lost device? Use a backup recovery code'}
            </button>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setStep('CREDENTIALS');
                  setTempToken('');
                  setOtpCode('');
                  setError(null);
                }}
                className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition"
              >
                {submitting ? 'Verifying...' : 'Verify & Sign In'}
              </button>
            </div>
          </form>
        )}

        {step === 'RECOVERY_CODES_DISPLAY' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>2FA enabled! Save these single-use backup recovery codes securely—they will not be shown again.</span>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-950 p-4 rounded-xl border border-slate-800 font-mono text-xs text-amber-300 text-center">
              {backupCodes.map((c) => (
                <div key={c} className="py-1 px-2 bg-slate-900 rounded border border-slate-800">
                  {c}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => router.replace('/admin')}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm transition"
            >
              I Have Saved My Codes — Enter Admin Desk
            </button>
          </div>
        )}

        <div className="pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <Link href="/" className="hover:text-amber-400 flex items-center gap-1 transition-colors">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Academy Home</span>
          </Link>
          <Link href="/auth/login" className="hover:text-amber-400 transition-colors">
            Student Login
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
          Loading Admin Portal...
        </div>
      }
    >
      <AdminLoginForm />
    </Suspense>
  );
}
