'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  RotateCcw,
  RefreshCw,
  Lock,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  BadgeCheck,
  X,
  AlertTriangle,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

type RefundRow = {
  id: string;
  orderId: string;
  orderNumber: string;
  studentName: string | null;
  studentEmail: string;
  productTitle: string | null;
  orderAmount: number | string;
  reason: string;
  status: string;
  lecturesWatchedCount: number;
  totalLecturesCount: number;
  watchPercentage: number;
  adminDecisionReason: string | null;
  requestedAt: string;
};

type RefundAction = 'APPROVE' | 'REJECT' | 'COMPLETE';

const STATUS_FILTERS = [
  'ALL',
  'REQUESTED',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'PROCESSING',
  'REFUNDED',
] as const;

export default function SuperAdminRefundsPage() {
  const router = useRouter();
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [selectedRefund, setSelectedRefund] = useState<RefundRow | null>(null);
  const [modalAction, setModalAction] = useState<RefundAction | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [refundTxnRef, setRefundTxnRef] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const fetchRefunds = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/super/refunds');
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
        setError(json?.error || 'Failed to load refund requests.');
        return;
      }
      setRefunds(Array.isArray(json?.refunds) ? json.refunds : []);
    } catch {
      setError('Network error while loading refund requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRefunds();
  }, []);

  const openModal = (refund: RefundRow, action: RefundAction) => {
    if (refund.status === 'REFUNDED' || refund.status === 'REJECTED') return;
    setSelectedRefund(refund);
    setModalAction(action);
    setDecisionReason('');
    setRefundTxnRef('');
    setConfirmed(false);
    setModalError(null);
    setActionSuccess(null);
  };

  const closeModal = () => {
    if (submitting) return;
    setSelectedRefund(null);
    setModalAction(null);
    setDecisionReason('');
    setRefundTxnRef('');
    setConfirmed(false);
    setModalError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRefund || !modalAction || submitting) return;

    const cleanReason = decisionReason.trim();
    if (!cleanReason) {
      setModalError('A non-empty decision reason is required.');
      return;
    }
    if (!confirmed) {
      setModalError('Please confirm this action before submitting.');
      return;
    }

    setSubmitting(true);
    setModalError(null);

    try {
      const payload: Record<string, string> = {
        action: modalAction,
        decisionReason: cleanReason,
      };
      if (modalAction === 'COMPLETE' && refundTxnRef.trim()) {
        payload.refundTxnRef = refundTxnRef.trim();
      }

      const res = await fetch(`/api/admin/super/refunds/${encodeURIComponent(selectedRefund.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setModalError(json?.error || 'Failed to process refund decision.');
        return;
      }

      setActionSuccess(json?.message || `Refund ${modalAction} completed for ${selectedRefund.orderNumber}.`);
      setSelectedRefund(null);
      setModalAction(null);
      await fetchRefunds();
    } catch {
      setModalError('Network error while submitting refund decision.');
    } finally {
      setSubmitting(false);
    }
  };

  if (forbidden) {
    return (
      <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#8A273D]/30 bg-white p-8 shadow-sm text-center">
          <Lock className="w-10 h-10 text-[#8A273D] mx-auto mb-3" />
          <h1 className="text-xl font-bold mb-2">Super Admin Access Required</h1>
          <p className="text-sm text-[#0F1E36]/70">
            Refund management is restricted to <span className="font-semibold">SUPER_ADMIN</span> accounts.
          </p>
        </div>
      </main>
    );
  }

  const filteredRefunds =
    statusFilter === 'ALL' ? refunds : refunds.filter((r) => r.status === statusFilter);

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#D4AF37]/30 pb-5">
          <div>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A273D] hover:underline mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Super Admin Dashboard
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1E36]">Refund Management</h1>
            <p className="text-sm text-[#0F1E36]/65 mt-1">
              Review student refund requests, approve/reject, and record completed payouts.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchRefunds}
            disabled={loading}
            className="inline-flex items-center gap-2 self-start sm:self-auto rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-sm font-medium hover:bg-[#0F1E36]/90 disabled:opacity-60 transition"
          >
            <RefreshCw className={`w-4 h-4 text-[#D4AF37] ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </header>

        {/* Status Filters */}
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition border ${
                statusFilter === status
                  ? 'bg-[#0F1E36] text-[#FAF7F0] border-[#0F1E36]'
                  : 'bg-white text-[#0F1E36] border-[#D4AF37]/40 hover:border-[#D4AF37]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>

        {actionSuccess ? (
          <div className="rounded-xl border border-emerald-700/20 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-center justify-between">
            <span>{actionSuccess}</span>
            <button type="button" onClick={() => setActionSuccess(null)} className="text-xs font-semibold underline">
              Dismiss
            </button>
          </div>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-[#8A273D]/30 bg-white p-5 text-sm text-[#8A273D]">{error}</div>
        ) : loading ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            Loading refund requests…
          </div>
        ) : filteredRefunds.length === 0 ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            No refund requests match the selected filter.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredRefunds.map((r) => {
              const isFinalized = r.status === 'REFUNDED' || r.status === 'REJECTED';
              return (
                <div
                  key={r.id}
                  className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm space-y-4"
                >
                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <RotateCcw className="w-4 h-4 text-[#8A273D]" />
                        <span className="font-bold text-[#0F1E36]">{r.orderNumber}</span>
                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#FAF7F0] border border-[#D4AF37]/40 text-[#0F1E36]">
                          {r.status}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-[#0F1E36]">
                        {r.studentName || 'Student'} ({r.studentEmail})
                      </p>
                      <p className="text-xs text-[#0F1E36]/70">
                        Product: <strong>{r.productTitle || 'N/A'}</strong> · Original Order Amount:{' '}
                        <strong>₹{Number(r.orderAmount || 0).toLocaleString('en-IN')}</strong>
                      </p>
                      <p className="text-xs text-[#0F1E36]/70">
                        Watch Progress: {r.lecturesWatchedCount}/{r.totalLecturesCount} lectures ({r.watchPercentage}%) ·
                        Requested: {new Date(r.requestedAt).toLocaleString('en-IN')}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isFinalized || r.status === 'APPROVED'}
                        onClick={() => openModal(r, 'APPROVE')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#0F1E36]/20 px-3 py-1.5 text-xs font-medium text-[#0F1E36] hover:border-[#D4AF37] disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={isFinalized}
                        onClick={() => openModal(r, 'REJECT')}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#8A273D]/30 px-3 py-1.5 text-xs font-medium text-[#8A273D] hover:bg-[#8A273D]/5 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={isFinalized}
                        onClick={() => openModal(r, 'COMPLETE')}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-3 py-1.5 text-xs font-medium hover:bg-[#0F1E36]/90 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <BadgeCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
                        Complete
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg bg-[#FAF7F0] p-3 text-xs space-y-1">
                    <p>
                      <strong>Student Reason:</strong> {r.reason}
                    </p>
                    {r.adminDecisionReason ? (
                      <p>
                        <strong>Admin Decision Reason:</strong> {r.adminDecisionReason}
                      </p>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {selectedRefund && modalAction ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white border border-[#D4AF37]/40 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#0F1E36]">
                {modalAction === 'APPROVE'
                  ? 'Approve Refund'
                  : modalAction === 'REJECT'
                    ? 'Reject Refund'
                    : 'Complete Refund'}
              </h2>
              <button type="button" onClick={closeModal} className="text-[#0F1E36]/60 hover:text-[#0F1E36]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-lg bg-[#FAF7F0] border border-[#D4AF37]/30 p-3 text-xs space-y-1">
              <p>
                Order: <strong>{selectedRefund.orderNumber}</strong> · Amount:{' '}
                <strong>₹{Number(selectedRefund.orderAmount || 0).toLocaleString('en-IN')}</strong>
              </p>
              {modalAction === 'APPROVE' ? (
                <p className="text-[#8A273D] flex items-start gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>Approval updates status only and does not confirm money has been transferred.</span>
                </p>
              ) : null}
              {modalAction === 'COMPLETE' ? (
                <p className="text-[#8A273D] flex items-start gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Completing records the refund as finalized, revokes entitlement, and generates a Credit Note. Ensure
                    actual payout is independently verified.
                  </span>
                </p>
              ) : null}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#0F1E36]/70 mb-1">
                  Decision Reason *
                </label>
                <textarea
                  rows={3}
                  value={decisionReason}
                  onChange={(e) => setDecisionReason(e.target.value)}
                  placeholder="Enter clear decision reason"
                  className="w-full rounded-lg border border-[#0F1E36]/20 px-3 py-2 text-sm focus:outline-none focus:border-[#D4AF37]"
                  required
                />
              </div>

              {modalAction === 'COMPLETE' ? (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-[#0F1E36]/70 mb-1">
                    Refund Transaction Reference (Optional)
                  </label>
                  <input
                    type="text"
                    value={refundTxnRef}
                    onChange={(e) => setRefundTxnRef(e.target.value)}
                    placeholder="Bank / UPI / Gateway reference"
                    className="w-full rounded-lg border border-[#0F1E36]/20 px-3 py-2 text-sm focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              ) : null}

              <label className="flex items-start gap-2 text-xs text-[#0F1E36]/80">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>I confirm this {modalAction.toLowerCase()} action for order {selectedRefund.orderNumber}.</span>
              </label>

              {modalError ? <p className="text-xs font-medium text-[#8A273D]">{modalError}</p> : null}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={submitting}
                  className="rounded-lg border border-[#0F1E36]/20 px-4 py-2 text-xs font-medium text-[#0F1E36]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#8A273D] text-white px-4 py-2 text-xs font-medium hover:bg-[#8A273D]/90 disabled:opacity-60"
                >
                  {submitting ? 'Submitting…' : `Confirm ${modalAction}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </main>
  );
}
