'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';

interface AdminDirectoryEntry {
  id: string;
  name: string;
  email: string;
  role: string;
  twoFactorEnabled: boolean;
  mustChangePassword?: boolean;
  isSelf: boolean;
}

interface IssuedPasswordResetPayload {
  resetToken: string;
  expiresAt: string;
  expiresInMinutes: number;
  target: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
}

interface AdminAccountSecurityModalProps {
  isOpen: boolean;
  onClose: () => void;
  isSuper: boolean;
}

export default function AdminAccountSecurityModal({
  isOpen,
  onClose,
  isSuper,
}: AdminAccountSecurityModalProps) {
  const [activeTab, setActiveTab] = useState<'recovery' | 'reset' | 'reset-password'>('recovery');

  // Self-service recovery code regeneration state
  const [totpCode, setTotpCode] = useState('');
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  // Super Admin target 2FA reset state
  const [admins, setAdmins] = useState<AdminDirectoryEntry[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [selectedAdminId, setSelectedAdminId] = useState('');
  const [resetAuthTotpCode, setResetAuthTotpCode] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');

  // Super Admin target Batch Admin password reset state
  const [selectedPasswordAdminId, setSelectedPasswordAdminId] = useState('');
  const [passwordResetTotpCode, setPasswordResetTotpCode] = useState('');
  const [confirmPasswordReset, setConfirmPasswordReset] = useState(false);
  const [issuingPasswordReset, setIssuingPasswordReset] = useState(false);
  const [passwordResetError, setPasswordResetError] = useState('');
  const [issuedResetPayload, setIssuedResetPayload] =
    useState<IssuedPasswordResetPayload | null>(null);
  const [copiedResetToken, setCopiedResetToken] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (!isSuper && (activeTab === 'reset' || activeTab === 'reset-password')) {
      setActiveTab('recovery');
    }
  }, [isOpen, isSuper, activeTab]);

  useEffect(() => {
    if (!isOpen || !isSuper || (activeTab !== 'reset' && activeTab !== 'reset-password')) return;

    let cancelled = false;
    async function loadAdmins() {
      setLoadingAdmins(true);
      if (activeTab === 'reset') {
        setResetError('');
      } else {
        setPasswordResetError('');
      }
      try {
        const res = await fetch('/api/admin/super/admins', {
          credentials: 'include',
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to load administrators.');
        }
        if (!cancelled) {
          const list: AdminDirectoryEntry[] = Array.isArray(data.admins) ? data.admins : [];
          setAdmins(list);
          const firstResettable = list.find((a) => !a.isSelf);
          setSelectedAdminId((prev) =>
            prev && list.some((a) => a.id === prev && !a.isSelf)
              ? prev
              : firstResettable?.id || ''
          );
          const firstBatchAdmin = list.find((a) => !a.isSelf && a.role === 'BATCH_ADMIN');
          setSelectedPasswordAdminId((prev) =>
            prev && list.some((a) => a.id === prev && !a.isSelf && a.role === 'BATCH_ADMIN')
              ? prev
              : firstBatchAdmin?.id || ''
          );
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Unable to load administrator list.';
          if (activeTab === 'reset') {
            setResetError(msg);
          } else {
            setPasswordResetError(msg);
          }
        }
      } finally {
        if (!cancelled) {
          setLoadingAdmins(false);
        }
      }
    }

    loadAdmins();
    return () => {
      cancelled = true;
    };
  }, [isOpen, isSuper, activeTab]);

  if (!isOpen) return null;

  const clearRecoveryState = () => {
    setTotpCode('');
    setConfirmRegenerate(false);
    setRecoveryError('');
    setRecoveryCodes([]);
    setCopied(false);
  };

  const clearResetState = () => {
    setSelectedAdminId('');
    setResetAuthTotpCode('');
    setConfirmReset(false);
    setResetError('');
    setResetSuccess('');
  };

  const clearPasswordResetState = () => {
    setSelectedPasswordAdminId('');
    setPasswordResetTotpCode('');
    setConfirmPasswordReset(false);
    setPasswordResetError('');
    setIssuedResetPayload(null);
    setCopiedResetToken(false);
  };

  const handleClose = () => {
    if (regenerating || resetting || issuingPasswordReset) return;
    clearRecoveryState();
    clearResetState();
    clearPasswordResetState();
    setActiveTab('recovery');
    onClose();
  };

  const handleSwitchTab = (tab: 'recovery' | 'reset' | 'reset-password') => {
    if (regenerating || resetting || issuingPasswordReset) return;
    if ((tab === 'reset' || tab === 'reset-password') && !isSuper) return;
    clearRecoveryState();
    clearPasswordResetState();
    setResetError('');
    setResetSuccess('');
    setConfirmReset(false);
    setActiveTab(tab);
  };

  const handleRegenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (regenerating) return;

    setRecoveryError('');
    const normalizedTotp = totpCode.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(normalizedTotp)) {
      setRecoveryError('Please enter a valid 6-digit authenticator code.');
      return;
    }
    if (!confirmRegenerate) {
      setRecoveryError('Please confirm invalidation of previous recovery codes.');
      return;
    }

    setRegenerating(true);
    try {
      const res = await fetch('/api/admin/account/recovery-codes/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ totpCode: normalizedTotp }),
      });

      const data = await res.json();
      if (!res.ok) {
        setRecoveryError(data.error || 'Failed to regenerate recovery codes.');
        return;
      }

      setRecoveryCodes(Array.isArray(data.recoveryCodes) ? data.recoveryCodes : []);
      setTotpCode('');
      setConfirmRegenerate(false);
      setCopied(false);
    } catch {
      setRecoveryError('Network error. Please try again.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleCopyCodes = async () => {
    if (recoveryCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'));
      setCopied(true);
    } catch {
      setRecoveryError('Clipboard write failed. Please copy the codes manually.');
    }
  };

  const selectedAdmin = admins.find((a) => a.id === selectedAdminId && !a.isSelf) || null;
  const eligibleBatchAdmins = admins.filter((a) => !a.isSelf && a.role === 'BATCH_ADMIN');
  const selectedPasswordAdmin =
    eligibleBatchAdmins.find((a) => a.id === selectedPasswordAdminId) || null;

  const handleIssueBatchAdminPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (issuingPasswordReset || !isSuper) return;

    setPasswordResetError('');
    if (!selectedPasswordAdmin) {
      setPasswordResetError('Please select an eligible Batch Administrator account.');
      return;
    }

    const normalizedTotp = passwordResetTotpCode.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(normalizedTotp)) {
      setPasswordResetError('Please enter your valid 6-digit Super Admin authenticator code.');
      return;
    }

    if (!confirmPasswordReset) {
      setPasswordResetError(
        'Please confirm invalidating existing sessions and issuing a one-time password reset token.'
      );
      return;
    }

    setIssuingPasswordReset(true);
    try {
      const res = await fetch(
        `/api/admin/super/admins/${encodeURIComponent(selectedPasswordAdmin.id)}/reset-password`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ totpCode: normalizedTotp }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setPasswordResetError(data.error || 'Failed to issue password reset token.');
        return;
      }

      setIssuedResetPayload({
        resetToken: data.resetToken,
        expiresAt: data.expiresAt,
        expiresInMinutes: data.expiresInMinutes,
        target: data.target,
      });
      setAdmins((prev) =>
        prev.map((a) =>
          a.id === selectedPasswordAdmin.id ? { ...a, mustChangePassword: true } : a
        )
      );
      setPasswordResetTotpCode('');
      setConfirmPasswordReset(false);
      setCopiedResetToken(false);
    } catch {
      setPasswordResetError('Network error. Please try again.');
    } finally {
      setIssuingPasswordReset(false);
    }
  };

  const handleCopyResetToken = async () => {
    if (!issuedResetPayload?.resetToken) return;
    try {
      await navigator.clipboard.writeText(issuedResetPayload.resetToken);
      setCopiedResetToken(true);
    } catch {
      setPasswordResetError('Clipboard write failed. Please copy the reset token manually.');
    }
  };

  const handleResetAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetting || !isSuper) return;

    setResetError('');
    setResetSuccess('');

    if (!selectedAdmin) {
      setResetError('Please select a target administrator (cannot reset your own account).');
      return;
    }
    const normalizedTotp = resetAuthTotpCode.replace(/\D/g, '').slice(0, 6);
    if (!/^\d{6}$/.test(normalizedTotp)) {
      setResetError('Please enter your valid 6-digit Super Admin authenticator code.');
      return;
    }
    if (!confirmReset) {
      setResetError('Please confirm resetting 2FA and recovery codes for the selected administrator.');
      return;
    }

    setResetting(true);
    try {
      const res = await fetch(
        `/api/admin/super/admins/${encodeURIComponent(selectedAdmin.id)}/reset-auth`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ totpCode: normalizedTotp }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setResetError(data.error || 'Failed to reset administrator 2FA.');
        return;
      }

      setAdmins((prev) =>
        prev.map((a) => (a.id === selectedAdmin.id ? { ...a, twoFactorEnabled: false } : a))
      );
      setResetAuthTotpCode('');
      setConfirmReset(false);
      setResetSuccess(
        data.message ||
          `2FA reset complete for ${selectedAdmin.email}. They must re-enroll 2FA on next login.`
      );
    } catch {
      setResetError('Network error. Please try again.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-security-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            <h2 id="admin-security-modal-title" className="text-base font-bold">
              2FA &amp; Recovery Security
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={regenerating || resetting || issuingPasswordReset}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isSuper && (
          <div className="flex border-b border-slate-800 bg-slate-950/30 px-6 gap-4 overflow-x-auto">
            <button
              type="button"
              onClick={() => handleSwitchTab('recovery')}
              className={`py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'recovery'
                  ? 'border-amber-400 text-amber-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              My Recovery Codes
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('reset')}
              className={`py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'reset'
                  ? 'border-amber-400 text-amber-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Super Admin: Reset Admin 2FA
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('reset-password')}
              className={`py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === 'reset-password'
                  ? 'border-amber-400 text-amber-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              Super Admin: Reset Admin Password
            </button>
          </div>
        )}

        <div className="p-6">
          {activeTab === 'recovery' ? (
            recoveryCodes.length > 0 ? (
              <div className="space-y-4">
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-amber-300">
                      Save these recovery codes now — they will only be shown once.
                    </p>
                    <p className="mt-1 text-amber-200/80">
                      All previous recovery codes have been invalidated. Store these in a secure
                      password manager before closing this dialog.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-sm text-emerald-300">
                  {recoveryCodes.map((code, idx) => (
                    <div
                      key={`${idx}-${code}`}
                      className="rounded-md bg-slate-900/90 border border-slate-800 px-3 py-2 text-center tracking-wider"
                    >
                      {code}
                    </div>
                  ))}
                </div>

                {recoveryError && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
                    {recoveryError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyCodes}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-amber-400" />
                        <span>Copy All Codes</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
                  >
                    I Have Saved Them — Clear &amp; Close
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleRegenerateCodes} className="space-y-4">
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs text-slate-300 flex items-start gap-2.5">
                  <KeyRound className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <p>
                    Regenerating backup recovery codes generates 8 fresh one-time codes and
                    immediately invalidates all previously issued recovery codes on your account.
                  </p>
                </div>

                {recoveryError && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
                    {recoveryError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Current 6-Digit Authenticator (TOTP) Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    disabled={regenerating}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-mono tracking-widest text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none disabled:opacity-50"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={confirmRegenerate}
                    disabled={regenerating}
                    onChange={(e) => setConfirmRegenerate(e.target.checked)}
                    className="mt-0.5 rounded border-slate-600 bg-slate-950 text-amber-500 focus:ring-amber-500"
                  />
                  <span>
                    I understand that generating new recovery codes will immediately invalidate all
                    previously issued recovery codes.
                  </span>
                </label>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={regenerating}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={regenerating || !/^\d{6}$/.test(totpCode) || !confirmRegenerate}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                    <span>{regenerating ? 'Regenerating...' : 'Regenerate Recovery Codes'}</span>
                  </button>
                </div>
              </form>
            )
          ) : activeTab === 'reset' ? (
            <form onSubmit={handleResetAdminAuth} className="space-y-4">
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-rose-300">
                    Super Admin Authentication / 2FA Reset
                  </p>
                  <p className="mt-1 text-rose-200/80">
                    Resets the selected administrator&apos;s TOTP 2FA enrollment and invalidates all
                    their recovery codes so they must set up 2FA again on next login. Password hash
                    and role are preserved. Self-reset is blocked.
                  </p>
                </div>
              </div>

              {resetError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
                  {resetError}
                </div>
              )}

              {resetSuccess && (
                <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
                  {resetSuccess}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Target Administrator Account
                </label>
                {loadingAdmins ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-slate-400">
                    Loading administrators...
                  </div>
                ) : admins.filter((a) => !a.isSelf).length === 0 ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-slate-400">
                    No other active administrator accounts available to reset.
                  </div>
                ) : (
                  <select
                    value={selectedAdminId}
                    disabled={resetting}
                    onChange={(e) => {
                      setSelectedAdminId(e.target.value);
                      setConfirmReset(false);
                      setResetSuccess('');
                      setResetError('');
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none disabled:opacity-50"
                  >
                    {admins.map((admin) => (
                      <option key={admin.id} value={admin.id} disabled={admin.isSelf}>
                        {admin.name} ({admin.email}) — {admin.role} —{' '}
                        {admin.isSelf
                          ? 'Current Account (Self-Reset Disallowed)'
                          : admin.twoFactorEnabled
                          ? '2FA Enrolled'
                          : '2FA Not Enrolled'}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {selectedAdmin && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs text-slate-300 space-y-1">
                  <div>
                    <span className="text-slate-400">Target:</span>{' '}
                    <span className="font-semibold text-white">{selectedAdmin.name}</span> (
                    {selectedAdmin.email})
                  </div>
                  <div>
                    <span className="text-slate-400">Role:</span>{' '}
                    <span className="font-semibold text-amber-300">{selectedAdmin.role}</span> |{' '}
                    <span className="text-slate-400">2FA Status:</span>{' '}
                    <span className="font-semibold text-slate-200">
                      {selectedAdmin.twoFactorEnabled ? 'Enrolled' : 'Not Enrolled'}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Super Admin 6-Digit Authenticator (TOTP) Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  disabled={resetting || !selectedAdmin}
                  value={resetAuthTotpCode}
                  onChange={(e) =>
                    setResetAuthTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="123456"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-mono tracking-widest text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none disabled:opacity-50"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmReset}
                  disabled={resetting || !selectedAdmin}
                  onChange={(e) => setConfirmReset(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-950 text-rose-500 focus:ring-rose-500"
                />
                <span>
                  I confirm resetting 2FA enrollment and invalidating all recovery codes for{' '}
                  {selectedAdmin ? selectedAdmin.email : 'the selected administrator'}.
                </span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={resetting}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={
                    resetting ||
                    !selectedAdmin ||
                    !/^\d{6}$/.test(resetAuthTotpCode) ||
                    !confirmReset
                  }
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {resetting ? 'Resetting 2FA...' : 'Reset Admin 2FA'}
                </button>
              </div>
            </form>
          ) : issuedResetPayload ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-amber-300">
                    Copy this one-time password reset token now — it will only be shown once.
                  </p>
                  <p className="mt-1 text-amber-200/80">
                    All existing sessions for{' '}
                    <span className="font-semibold text-white">
                      {issuedResetPayload.target.email}
                    </span>{' '}
                    have been invalidated. Deliver this token securely so they can redeem it at{' '}
                    <span className="font-mono text-amber-300">/admin/reset-password</span> within{' '}
                    {issuedResetPayload.expiresInMinutes} minutes.
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs text-slate-300 space-y-1">
                <div>
                  <span className="text-slate-400">Target Batch Admin:</span>{' '}
                  <span className="font-semibold text-white">
                    {issuedResetPayload.target.name}
                  </span>{' '}
                  ({issuedResetPayload.target.email})
                </div>
                <div>
                  <span className="text-slate-400">Role:</span>{' '}
                  <span className="font-semibold text-amber-300">
                    {issuedResetPayload.target.role}
                  </span>{' '}
                  | <span className="text-slate-400">Expires:</span>{' '}
                  <span className="font-mono text-slate-200">
                    {new Date(issuedResetPayload.expiresAt).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs text-emerald-300 break-all select-all">
                {issuedResetPayload.resetToken}
              </div>

              {passwordResetError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
                  {passwordResetError}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleCopyResetToken}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition-colors"
                >
                  {copiedResetToken ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied Token</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-amber-400" />
                      <span>Copy Reset Token</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
                >
                  Clear Token &amp; Close
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleIssueBatchAdminPasswordReset} className="space-y-4">
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-rose-300">
                    Super Admin: Reset Admin Password
                  </p>
                  <p className="mt-1 text-rose-200/80">
                    Issues a single-use 20-minute password reset token for an eligible Batch
                    Administrator. All existing sessions for that administrator will be immediately
                    invalidated, and they must set a new password and sign in with 2FA.
                  </p>
                </div>
              </div>

              {passwordResetError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
                  {passwordResetError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Target Batch Administrator Account
                </label>
                {loadingAdmins ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-slate-400">
                    Loading administrators...
                  </div>
                ) : eligibleBatchAdmins.length === 0 ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs text-slate-400">
                    No eligible active Batch Administrator accounts available.
                  </div>
                ) : (
                  <select
                    value={selectedPasswordAdminId}
                    disabled={issuingPasswordReset}
                    onChange={(e) => {
                      setSelectedPasswordAdminId(e.target.value);
                      setConfirmPasswordReset(false);
                      setPasswordResetError('');
                    }}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none disabled:opacity-50"
                  >
                    {eligibleBatchAdmins.map((admin) => (
                      <option key={admin.id} value={admin.id}>
                        {admin.name} ({admin.email}) — {admin.role}
                        {admin.mustChangePassword ? ' — Reset Pending' : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {selectedPasswordAdmin && (
                <div className="rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs text-slate-300 space-y-1">
                  <div>
                    <span className="text-slate-400">Target Identity:</span>{' '}
                    <span className="font-semibold text-white">{selectedPasswordAdmin.name}</span>{' '}
                    ({selectedPasswordAdmin.email})
                  </div>
                  <div>
                    <span className="text-slate-400">Role:</span>{' '}
                    <span className="font-semibold text-amber-300">
                      {selectedPasswordAdmin.role}
                    </span>{' '}
                    | <span className="text-slate-400">2FA Status:</span>{' '}
                    <span className="font-semibold text-slate-200">
                      {selectedPasswordAdmin.twoFactorEnabled ? 'Enrolled' : 'Not Enrolled'}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Super Admin 6-Digit Authenticator (TOTP) Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  disabled={issuingPasswordReset || !selectedPasswordAdmin}
                  value={passwordResetTotpCode}
                  onChange={(e) =>
                    setPasswordResetTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="123456"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-mono tracking-widest text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none disabled:opacity-50"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmPasswordReset}
                  disabled={issuingPasswordReset || !selectedPasswordAdmin}
                  onChange={(e) => setConfirmPasswordReset(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-950 text-rose-500 focus:ring-rose-500"
                />
                <span>
                  I confirm invalidating all active sessions and issuing a one-time password reset
                  token for{' '}
                  {selectedPasswordAdmin
                    ? `${selectedPasswordAdmin.name} (${selectedPasswordAdmin.email})`
                    : 'the selected Batch Administrator'}
                  .
                </span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={issuingPasswordReset}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={
                    issuingPasswordReset ||
                    !selectedPasswordAdmin ||
                    !/^\d{6}$/.test(passwordResetTotpCode) ||
                    !confirmPasswordReset
                  }
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {issuingPasswordReset ? 'Issuing Reset Token...' : 'Issue Password Reset Token'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
