'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Users,
  ShieldCheck,
  KeyRound,
  RefreshCw,
  Lock,
  Copy,
  Check,
  AlertTriangle,
  ArrowLeft,
  Trash2,
  X,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

type AdminRow = {
  id: string;
  name: string;
  email: string;
  role: 'SUPER_ADMIN' | 'BATCH_ADMIN' | string;
  twoFactorEnabled: boolean;
  mustChangePassword: boolean;
  isSelf: boolean;
};

type ModalAction = 'reset-auth' | 'reset-password';

type IssuedTokenInfo = {
  resetToken: string;
  expiresAt: string;
  expiresInMinutes: number;
  targetEmail: string;
  message: string;
};

export default function SuperAdminAdminsPage() {
  const router = useRouter();
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [selectedAdmin, setSelectedAdmin] = useState<AdminRow | null>(null);
  const [modalAction, setModalAction] = useState<ModalAction | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // One-time in-memory token display only (never persisted or logged)
  const [issuedToken, setIssuedToken] = useState<IssuedTokenInfo | null>(null);
  const [copied, setCopied] = useState(false);

  // Create Admin modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createRole, setCreateRole] = useState<'BATCH_ADMIN' | 'SUPER_ADMIN'>('BATCH_ADMIN');
  const [createPassword, setCreatePassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Delete Admin modal state
  const [deleteTarget, setDeleteTarget] = useState<AdminRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDeleteAdmin = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/admin/super/admins/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(json?.error || 'Failed to delete administrator.');
        return;
      }
      setActionSuccess(json?.message || `Administrator "${deleteTarget.name}" removed.`);
      setDeleteTarget(null);
      await fetchAdmins();
    } catch {
      setDeleteError('Network error while deleting administrator.');
    } finally {
      setDeleting(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const name = createName.trim();
    const email = createEmail.trim().toLowerCase();
    if (!name || !email) {
      setCreateError('Full name and email are required.');
      return;
    }
    if (createPassword.length < 12) {
      setCreateError('Initial password must be at least 12 characters.');
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/admin/super/admins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, role: createRole, temporaryPassword: createPassword }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateError(json?.error || 'Failed to create administrator.');
        return;
      }
      setActionSuccess(`${createRole === 'SUPER_ADMIN' ? 'Super Admin' : 'Batch Admin'} "${name}" created successfully.`);
      setShowCreateModal(false);
      setCreateName('');
      setCreateEmail('');
      setCreateRole('BATCH_ADMIN');
      setCreatePassword('');
      await fetchAdmins();
    } catch {
      setCreateError('Network error while creating administrator.');
    } finally {
      setCreating(false);
    }
  };

  const fetchAdmins = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/super/admins');
      if (res.status === 401) {
        router.replace('/admin/login');
        return;
      }
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error || 'Failed to load administrator directory.');
        return;
      }
      setAdmins(Array.isArray(json?.admins) ? json.admins : []);
    } catch {
      setError('Network error while loading administrator directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdmins();
  }, []);

  const openModal = (admin: AdminRow, action: ModalAction) => {
    if (admin.isSelf) return;
    setSelectedAdmin(admin);
    setModalAction(action);
    setTotpCode('');
    setModalError(null);
    setActionSuccess(null);
  };

  const closeModal = () => {
    setSelectedAdmin(null);
    setModalAction(null);
    setTotpCode('');
    setModalError(null);
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdmin || !modalAction || selectedAdmin.isSelf) return;

    const cleanCode = totpCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setModalError('Enter a valid 6-digit Super Admin authenticator TOTP code.');
      return;
    }

    setSubmitting(true);
    setModalError(null);

    try {
      const endpoint =
        modalAction === 'reset-auth'
          ? `/api/admin/super/admins/${encodeURIComponent(selectedAdmin.id)}/reset-auth`
          : `/api/admin/super/admins/${encodeURIComponent(selectedAdmin.id)}/reset-password`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ totpCode: cleanCode }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(json?.error || 'Action failed. Please verify your TOTP code and try again.');
        return;
      }

      if (modalAction === 'reset-password' && json?.resetToken) {
        setIssuedToken({
          resetToken: json.resetToken,
          expiresAt: json.expiresAt,
          expiresInMinutes: json.expiresInMinutes || 20,
          targetEmail: json?.target?.email || selectedAdmin.email,
          message: json.message || 'One-time password reset token issued.',
        });
        setCopied(false);
      } else {
        setActionSuccess(json?.message || `Authentication reset completed for ${selectedAdmin.email}.`);
      }

      closeModal();
      await fetchAdmins();
    } catch {
      setModalError('Network error while executing security action.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyToken = async () => {
    if (!issuedToken?.resetToken) return;
    try {
      await navigator.clipboard.writeText(issuedToken.resetToken);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (forbidden) {
    return (
      <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#8A273D]/30 bg-white p-8 shadow-sm text-center">
          <Lock className="w-10 h-10 text-[#8A273D] mx-auto mb-3" />
          <h1 className="text-xl font-bold mb-2">Super Admin Access Required</h1>
          <p className="text-sm text-[#0F1E36]/70">
            Administrator management is restricted to <span className="font-semibold">SUPER_ADMIN</span> accounts.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#D4AF37]/30 pb-5">
          <div>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A273D] hover:underline mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Super Admin Dashboard
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1E36]">Batch Admin Management</h1>
            <p className="text-sm text-[#0F1E36]/65 mt-1">
              Directory of active administrators and step-up TOTP security actions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] text-[#0F1E36] px-4 py-2 text-sm font-bold hover:bg-[#c5a02e] transition"
            >
              <Users className="w-4 h-4" />
              Create Admin
            </button>
            <button
              type="button"
              onClick={fetchAdmins}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-sm font-medium hover:bg-[#0F1E36]/90 disabled:opacity-60 transition"
            >
            <RefreshCw className={`w-4 h-4 text-[#D4AF37] ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          </div>
        </header>

        {actionSuccess ? (
          <div className="rounded-xl border border-emerald-700/20 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-center justify-between">
            <span>{actionSuccess}</span>
            <button type="button" onClick={() => setActionSuccess(null)} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        ) : null}

        {issuedToken ? (
          <div className="rounded-xl border border-[#D4AF37] bg-white p-5 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2 text-[#8A273D] font-semibold">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>One-Time Password Reset Token ({issuedToken.targetEmail})</span>
              </div>
              <button
                type="button"
                onClick={() => setIssuedToken(null)}
                className="text-xs font-semibold text-[#0F1E36]/60 hover:text-[#0F1E36]"
              >
                Clear &amp; Close
              </button>
            </div>
            <p className="text-xs text-[#0F1E36]/75">
              This token is displayed <strong>only once</strong>, is <strong>single-use</strong>, and expires in{' '}
              <strong>{issuedToken.expiresInMinutes} minutes</strong>. Deliver it securely to the administrator.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <code className="flex-1 rounded-lg bg-[#FAF7F0] border border-[#0F1E36]/15 px-3 py-2 text-xs break-all select-all">
                {issuedToken.resetToken}
              </code>
              <button
                type="button"
                onClick={handleCopyToken}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-xs font-medium hover:bg-[#0F1E36]/90"
              >
                {copied ? <Check className="w-4 h-4 text-[#D4AF37]" /> : <Copy className="w-4 h-4 text-[#D4AF37]" />}
                {copied ? 'Copied' : 'Copy Token'}
              </button>
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-[#8A273D]/30 bg-white p-5 text-sm text-[#8A273D]">{error}</div>
        ) : loading ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            Loading administrator directory…
          </div>
        ) : admins.length === 0 ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            No active administrators found.
          </div>
        ) : (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#0F1E36] text-[#FAF7F0] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Administrator</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">2FA</th>
                    <th className="px-4 py-3">Password Status</th>
                    <th className="px-4 py-3 text-right">Security Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0F1E36]/10">
                  {admins.map((admin) => (
                    <tr key={admin.id} className="hover:bg-[#FAF7F0]/60">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#0F1E36] flex items-center gap-2">
                          <Users className="w-4 h-4 text-[#8A273D]" />
                          <span>{admin.name || 'Unnamed Admin'}</span>
                          {admin.isSelf ? (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#0F1E36]">
                              You
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-[#0F1E36]/65 mt-0.5">{admin.email}</div>
                      </td>
                      <td className="px-4 py-3 font-medium">{admin.role}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                            admin.twoFactorEnabled
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {admin.twoFactorEnabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {admin.mustChangePassword ? (
                          <span className="text-xs font-semibold text-[#8A273D]">Must Change Password</span>
                        ) : (
                          <span className="text-xs text-[#0F1E36]/70">Active</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            disabled={admin.isSelf}
                            onClick={() => openModal(admin, 'reset-auth')}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#0F1E36]/20 px-3 py-1.5 text-xs font-medium text-[#0F1E36] hover:border-[#D4AF37] disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-[#8A273D]" />
                            Reset Auth
                          </button>
                          <button
                            type="button"
                            disabled={admin.isSelf || admin.role !== 'BATCH_ADMIN'}
                            onClick={() => openModal(admin, 'reset-password')}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-3 py-1.5 text-xs font-medium hover:bg-[#0F1E36]/90 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <KeyRound className="w-3.5 h-3.5 text-[#D4AF37]" />
                            Issue Password Reset
                          </button>
                          <button
                            type="button"
                            disabled={admin.isSelf}
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(admin);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#8A273D]/40 bg-[#8A273D]/10 text-[#8A273D] px-3 py-1.5 text-xs font-semibold hover:bg-[#8A273D]/20 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete Admin
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Step-Up TOTP Confirmation Modal */}
      {selectedAdmin && modalAction ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white border border-[#D4AF37]/40 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#0F1E36]">
                {modalAction === 'reset-auth' ? 'Reset Administrator 2FA / Auth' : 'Issue One-Time Password Reset'}
              </h2>
              <button type="button" onClick={closeModal} className="text-[#0F1E36]/60 hover:text-[#0F1E36]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#0F1E36]/75">
              Target: <strong>{selectedAdmin.email}</strong> ({selectedAdmin.role})
            </p>
            <form onSubmit={handleConfirmAction} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#0F1E36]/70 mb-1">
                  Super Admin Step-Up TOTP Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="6-digit authenticator code"
                  className="w-full rounded-lg border border-[#0F1E36]/20 px-3 py-2 text-sm focus:outline-none focus:border-[#D4AF37]"
                  required
                />
              </div>
              {modalError ? <p className="text-xs font-medium text-[#8A273D]">{modalError}</p> : null}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg border border-[#0F1E36]/20 px-4 py-2 text-xs font-medium text-[#0F1E36]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#8A273D] text-white px-4 py-2 text-xs font-medium hover:bg-[#8A273D]/90 disabled:opacity-60"
                >
                  {submitting ? 'Verifying…' : 'Confirm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {showCreateModal ? (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4 text-[#0F1E36]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Create Administrator</h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="text-neutral-500 hover:text-[#0F1E36]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateAdmin} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Full Name *</label>
                <input
                  required
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. Prof. Anita Sharma"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email *</label>
                <input
                  required
                  type="email"
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="admin@mkai2techacademy.com"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Role *</label>
                <select
                  value={createRole}
                  onChange={(e) => setCreateRole(e.target.value as 'BATCH_ADMIN' | 'SUPER_ADMIN')}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
                >
                  <option value="BATCH_ADMIN">BATCH_ADMIN (Teacher)</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Initial Temporary Password * (min 12 chars)</label>
                <input
                  required
                  type="password"
                  minLength={12}
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder="Minimum 12 characters"
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50"
                />
                <p className="text-[11px] text-neutral-500 mt-1">
                  Mandatory password change and 2FA setup are enforced on first login.
                </p>
              </div>
              {createError && (
                <div className="rounded-lg border border-[#8A273D]/30 bg-[#8A273D]/10 px-3 py-2 text-[#8A273D]">
                  {createError}
                </div>
              )}
              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-[#D4AF37] text-[#0F1E36] px-4 py-2 text-xs font-bold hover:bg-[#c5a02e] disabled:opacity-60"
                >
                  {creating ? 'Creating…' : 'Create Admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {deleteTarget ? (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4 text-[#0F1E36]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#8A273D]">Delete Admin Account</h2>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="text-neutral-500 hover:text-[#0F1E36]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-xl bg-[#FAF7F0] border border-neutral-200 p-4 text-xs space-y-1">
              <p><span className="font-semibold">Name:</span> {deleteTarget.name}</p>
              <p><span className="font-semibold">Email:</span> {deleteTarget.email}</p>
              <p><span className="font-semibold">Role:</span> {deleteTarget.role}</p>
            </div>
            <p className="text-xs text-[#0F1E36]/75 leading-relaxed">
              This will safely deactivate this account, invalidate all active sessions, and revoke all course and batch assignments immediately. Historical audit, payment, invoice, and course records are preserved.
            </p>
            {deleteError && (
              <div className="rounded-lg border border-[#8A273D]/30 bg-[#8A273D]/10 px-3 py-2 text-xs text-[#8A273D]">
                {deleteError}
              </div>
            )}
            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAdmin}
                className="rounded-lg bg-[#8A273D] text-white px-4 py-2 text-xs font-bold hover:bg-[#8A273D]/90 disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
