'use client';

import React, { useState, useEffect } from 'react';
import { QrCode, CheckCircle, XCircle, Eye, Settings, RefreshCw } from 'lucide-react';

export default function AdminUpiPaymentsPage() {
  const [tab, setTab] = useState<'queue' | 'settings'>('queue');
  const [orders, setOrders] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('VERIFICATION_PENDING');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Reject modal state
  const [rejectOrder, setRejectOrder] = useState<any | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // UPI Settings state
  const [isManualUpiEnabled, setIsManualUpiEnabled] = useState(true);
  const [upiId, setUpiId] = useState('');
  const [displayName, setDisplayName] = useState('M KAI² TECH ACADEMY');
  const [qrImageUrl, setQrImageUrl] = useState('');
  const [studentInstructions, setStudentInstructions] = useState('');
  const [supportContact, setSupportContact] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    loadQueue();
    loadSettings();
  }, [statusFilter]);

  async function loadQueue() {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/super/upi-payments?status=${statusFilter}`);
      if (res.ok) {
        const json = await res.json();
        setOrders(json.data || []);
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadSettings() {
    const res = await fetch('/api/admin/super/upi-settings');
    if (res.ok) {
      const json = await res.json();
      const d = json.data;
      if (d) {
        setIsManualUpiEnabled(Boolean(d.isManualUpiEnabled));
        setUpiId(d.upiId || '');
        setDisplayName(d.displayName || 'M KAI² TECH ACADEMY');
        setQrImageUrl(d.qrImageUrl || '');
        setStudentInstructions(d.studentInstructions || '');
        setSupportContact(d.supportContact || '');
      }
    }
  }

  async function handleVerify(orderId: string, action: 'APPROVE' | 'REJECT', submissionId?: string) {
    setSubmittingId(orderId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/super/upi-payments/${orderId}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          submissionId,
          ...(action === 'REJECT' ? { rejectionReason } : {}),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setFeedback(
          action === 'APPROVE'
            ? `Order verified & fulfilled! Invoice: ${json.invoiceNumber}`
            : 'Payment submission rejected and student notified.'
        );
        setRejectOrder(null);
        setRejectionReason('');
        await loadQueue();
      } else {
        setFeedback(`Error: ${json.error || 'Verification failed'}`);
      }
    } finally {
      setSubmittingId(null);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/super/upi-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isManualUpiEnabled,
          upiId,
          displayName,
          qrImageUrl,
          studentInstructions,
          supportContact,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setFeedback('Manual UPI QR settings saved and logged to audit trail.');
      } else {
        setFeedback(`Error: ${json.error || 'Failed to save settings'}`);
      }
    } finally {
      setSavingSettings(false);
    }
  }

  function handleQrFileSelect(file: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setQrImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <QrCode className="w-6 h-6 text-amber-400" />
            <span>Manual UPI Payments &amp; QR Configuration</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Verify student UTR submissions against bank statements before granting course access.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setTab('queue')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              tab === 'queue' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
            }`}
          >
            Verification Queue
          </button>
          <button
            onClick={() => setTab('settings')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
              tab === 'settings' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            <span>UPI QR Settings</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-slate-900 border border-amber-500/30 text-xs text-amber-300">
          {feedback}
        </div>
      )}

      {tab === 'queue' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex gap-2">
              {['VERIFICATION_PENDING', 'SUCCESSFUL', 'FAILED', 'ALL'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                    statusFilter === st ? 'bg-slate-700 text-white' : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
            <button
              onClick={loadQueue}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300 flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="p-8 text-center text-slate-400 text-sm">Loading UPI submissions...</div>
          ) : orders.length === 0 ? (
            <div className="p-10 bg-slate-900 border border-slate-800 rounded-2xl text-center text-slate-400 text-sm">
              No Manual UPI orders found in this filter.
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => {
                const latest = order.submissions?.[0];
                return (
                  <div
                    key={order.id}
                    className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-xs font-bold text-amber-400">{order.orderNumber}</span>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-bold">
                          {order.status}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-white">
                        {order.productTitle} — ₹{Number(order.finalAmount).toLocaleString('en-IN')}
                      </p>
                      <p className="text-xs text-slate-400">
                        Student: {order.student?.name} ({order.student?.email})
                      </p>
                      {latest && (
                        <div className="text-xs text-slate-300 pt-1 space-y-0.5">
                          <p>
                            Latest UTR: <span className="font-mono font-bold text-emerald-300">{latest.utrNumber}</span>{' '}
                            <span className="text-slate-500">({latest.status})</span>
                          </p>
                          {latest.rejectionReason && (
                            <p className="text-rose-400">Rejection Reason: {latest.rejectionReason}</p>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {latest?.hasScreenshot && (
                        <a
                          href={`/api/checkout/upi-proof/${latest.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Proof
                        </a>
                      )}
                      {order.status === 'VERIFICATION_PENDING' && latest?.status === 'PENDING_VERIFICATION' && (
                        <>
                          <button
                            disabled={submittingId === order.id}
                            onClick={() => handleVerify(order.id, 'APPROVE', latest.id)}
                            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-1.5"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            Approve &amp; Activate
                          </button>
                          <button
                            disabled={submittingId === order.id}
                            onClick={() => {
                              setRejectOrder({ order, submissionId: latest.id });
                              setRejectionReason('');
                            }}
                            className="px-4 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-xs font-bold flex items-center gap-1.5"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={handleSaveSettings} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 max-w-2xl">
          <label className="flex items-center gap-2.5 text-sm font-bold text-white">
            <input
              type="checkbox"
              checked={isManualUpiEnabled}
              onChange={(e) => setIsManualUpiEnabled(e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
            <span>Enable Manual UPI QR Checkout</span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Academy UPI ID</label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="mkai2academy@okicici"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Payment Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">UPI QR Image (Upload PNG/JPG or Paste URL)</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => handleQrFileSelect(e.target.files?.[0] || null)}
              className="w-full text-xs text-slate-400 mb-2"
            />
            <input
              type="text"
              value={qrImageUrl}
              onChange={(e) => setQrImageUrl(e.target.value)}
              placeholder="data:image/png;base64,... or https://..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-slate-300 font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Student Instructions</label>
            <textarea
              rows={3}
              value={studentInstructions}
              onChange={(e) => setStudentInstructions(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Optional Support Contact</label>
            <input
              type="text"
              value={supportContact}
              onChange={(e) => setSupportContact(e.target.value)}
              placeholder="WhatsApp / Email for payment help"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            {savingSettings ? 'Saving...' : 'Save Manual UPI Settings'}
          </button>
        </form>
      )}

      {rejectOrder && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-white">Reject Payment Proof ({rejectOrder.order.orderNumber})</h3>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Explain why the UTR could not be verified (e.g., UTR not found in bank statement, amount mismatch)..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setRejectOrder(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-800 text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                disabled={!rejectionReason.trim() || submittingId === rejectOrder.order.id}
                onClick={() => handleVerify(rejectOrder.order.id, 'REJECT', rejectOrder.submissionId)}
                className="flex-1 py-2.5 rounded-xl bg-rose-500 text-xs font-bold text-white"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
