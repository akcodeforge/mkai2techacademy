'use client';

import React, { useState, useEffect } from 'react';
import {
  FileText,
  Printer,
  X,
  AlertTriangle,
  CheckCircle,
  HelpCircle,
  Calendar,
  Receipt,
  RotateCcw,
} from 'lucide-react';

export default function StudentOrdersPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);
  const [refundModalOrder, setRefundModalOrder] = useState<any | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundSubmitting, setRefundSubmitting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [resubmitOrder, setResubmitOrder] = useState<any | null>(null);
  const [resubmitUtr, setResubmitUtr] = useState('');
  const [resubmitFile, setResubmitFile] = useState<File | null>(null);
  const [resubmitSubmitting, setResubmitSubmitting] = useState(false);

  useEffect(() => {
    fetchOrders();
  }, []);

  const fetchOrders = async () => {
    try {
      const res = await fetch('/api/student/orders');
      if (res.ok) {
        const json = await res.json();
        setOrders(json.data || []);
      }
    } catch (err) {
      console.error('Failed to load orders:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundModalOrder) return;
    setRefundSubmitting(true);
    setActionFeedback(null);

    try {
      const res = await fetch(`/api/student/orders/${refundModalOrder.id}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: refundReason }),
      });

      const json = await res.json();
      if (res.ok) {
        setActionFeedback('Refund request submitted successfully! Our billing team will process it within 3 business days.');
        setRefundModalOrder(null);
        setRefundReason('');
        fetchOrders();
      } else {
        setActionFeedback(`Refund request rejected: ${json.error || json.details}`);
      }
    } catch {
      setActionFeedback('Failed to submit refund request due to network error.');
    } finally {
      setRefundSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Retrieving your order and billing history...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white">My Orders & GST Invoices</h1>
        <p className="text-sm text-slate-400 mt-1">
          Access your official GST-compliant tax invoices, track payment receipts, and manage course refund requests.
        </p>
      </div>

      {actionFeedback && (
        <div className="p-4 rounded-xl bg-slate-900 border border-amber-500/30 text-amber-300 text-sm flex items-center justify-between">
          <span>{actionFeedback}</span>
          <button
            onClick={() => setActionFeedback(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Orders Table */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xl">
        {orders.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-3">
            <Receipt className="w-10 h-10 text-slate-600 mx-auto" />
            <h3 className="text-base font-bold text-white">No Purchase History</h3>
            <p className="text-xs">You have not enrolled in any paid courses or batches yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-300">
              <thead className="bg-slate-950/80 text-xs text-slate-400 uppercase tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-4 px-6">Order Details</th>
                  <th className="py-4 px-6">Product Item</th>
                  <th className="py-4 px-6">Amount</th>
                  <th className="py-4 px-6">Status</th>
                  <th className="py-4 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {orders.map((order) => {
                  const eligibility = order.refundEligibility;
                  return (
                    <tr key={order.id} className="hover:bg-slate-850 transition-colors">
                      <td className="py-4 px-6">
                        <span className="font-mono font-bold text-white block">
                          {order.orderNumber}
                        </span>
                        <span className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                          <Calendar className="w-3 h-3" />
                          {new Date(order.createdAt).toLocaleDateString()}
                        </span>
                      </td>

                      <td className="py-4 px-6">
                        <span className="font-semibold text-slate-100 block">
                          {order.itemTitle}
                        </span>
                        <span className="text-xs text-amber-400 font-medium">
                          {order.productType}
                        </span>
                      </td>

                      <td className="py-4 px-6">
                        <span className="font-extrabold text-white text-base">
                          ₹{order.finalAmount.toLocaleString('en-IN')}
                        </span>
                        <span className="text-[11px] text-slate-400 block">
                          Taxable: ₹{order.taxableAmount.toLocaleString('en-IN')}
                        </span>
                      </td>

                      <td className="py-4 px-6">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                            order.status === 'SUCCESSFUL'
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                              : order.status === 'REFUNDED' || order.status === 'FAILED'
                              ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                              : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                          }`}
                        >
                          <CheckCircle className="w-3 h-3" />
                          {order.status === 'VERIFICATION_PENDING' ? 'VERIFICATION PENDING' : order.status}
                        </span>
                        {order.upiSubmissions?.[0] && (
                          <span className="text-[10px] text-slate-400 block mt-1 font-mono">
                            UTR: {order.upiSubmissions[0].utrNumber}
                          </span>
                        )}
                        {order.status === 'FAILED' && order.upiSubmissions?.[0]?.rejectionReason && (
                          <span className="text-[10px] text-rose-400 block mt-0.5 max-w-xs">
                            Rejected: {order.upiSubmissions[0].rejectionReason}
                          </span>
                        )}
                        {order.refund && (
                          <span className="text-[10px] text-amber-300 block mt-1">
                            Refund: {order.refund.status}
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-6 text-right space-x-2">
                        {order.paymentGateway === 'MANUAL_UPI' &&
                          (order.status === 'FAILED' || order.status === 'PENDING') && (
                            <button
                              onClick={() => {
                                setResubmitOrder(order);
                                setResubmitUtr('');
                                setResubmitFile(null);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
                            >
                              {order.status === 'FAILED' ? 'Resubmit UTR' : 'Submit UTR'}
                            </button>
                          )}

                        {order.invoice && (
                          <button
                            onClick={() => setSelectedInvoice(order.invoice)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors"
                          >
                            <FileText className="w-3.5 h-3.5 text-amber-400" />
                            <span>Tax Invoice</span>
                          </button>
                        )}

                        {order.status === 'SUCCESSFUL' && !order.refund && (
                          eligibility?.isEligible ? (
                            <button
                              onClick={() => {
                                setRefundModalOrder(order);
                                setRefundReason('');
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-semibold border border-rose-500/30 transition-colors"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Request Refund</span>
                            </button>
                          ) : (
                            <span
                              title={eligibility?.reason}
                              className="text-[11px] text-slate-500 cursor-help underline decoration-dotted"
                            >
                              Refund Ineligible
                            </span>
                          )
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 2. Official GST Tax Invoice Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-6 md:p-8 space-y-6 text-slate-200 shadow-2xl relative">
            <button
              onClick={() => setSelectedInvoice(null)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Printable Invoice Header */}
            <div className="border-b border-slate-800 pb-4 flex justify-between items-start">
              <div>
                <h2 className="text-xl font-black text-white tracking-wide">
                  M KAI² TECH ACADEMY
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Hazratganj, Lucknow, Uttar Pradesh, India
                </p>
                <p className="text-xs text-amber-400 font-semibold mt-1">
                  SAC Classification: {selectedInvoice.sacCode || '[Pending Accountant Determination]'}
                </p>
              </div>
              <div className="text-right">
                <span className="px-3 py-1 rounded bg-amber-500/20 text-amber-400 font-mono text-xs font-bold block">
                  PROVISIONAL TUITION RECEIPT
                </span>
                <span className="text-xs text-slate-400 block mt-1 font-mono">
                  {selectedInvoice.invoiceNumber}
                </span>
                <span className="text-[11px] text-slate-500 block">
                  Date: {new Date(selectedInvoice.issuedAt).toLocaleDateString()}
                </span>
              </div>
            </div>

            {/* Billed To */}
            <div className="grid grid-cols-2 gap-4 text-xs bg-slate-950/60 p-4 rounded-xl border border-slate-800">
              <div>
                <span className="text-slate-500 font-semibold uppercase block">Billed To:</span>
                <span className="font-bold text-white text-sm block mt-0.5">
                  {selectedInvoice.recipientName}
                </span>
                <span className="text-slate-400 block">
                  Place of Supply: {selectedInvoice.recipientState}
                </span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 font-semibold uppercase block">Status:</span>
                <span className="text-emerald-400 font-bold text-sm block mt-0.5">PAID</span>
                <span className="text-slate-400 block">Payment Mode: Manual UPI QR</span>
              </div>
            </div>

            {/* Itemized Line Items & Tax Breakdown */}
            <div className="space-y-3">
              <div className="border border-slate-800 rounded-xl overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase">
                    <tr>
                      <th className="py-2.5 px-4 text-left">Description</th>
                      <th className="py-2.5 px-4 text-right">Tuition Amount</th>
                      <th className="py-2.5 px-4 text-right">Applicable Tax</th>
                      <th className="py-2.5 px-4 text-right">Total Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    <tr>
                      <td className="py-3 px-4 font-semibold text-white">
                        Curriculum Tuition & LMS Access
                      </td>
                      <td className="py-3 px-4 text-right">
                        ₹{selectedInvoice.totalAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-400">
                        [Pending Accountant Sign-Off]
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-amber-400">
                        ₹{selectedInvoice.totalAmount.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Statutory Tax Notice */}
              <div className="bg-slate-950/40 p-3 rounded-xl border border-slate-800 space-y-1.5 text-xs text-slate-300">
                <p className="text-[11px] text-slate-400 leading-relaxed italic">
                  * Tuition receipt notice: Exact GST rate applicability (CGST/SGST/IGST) and tax itemization are subject to written confirmation from the Academy’s chartered accountant. No legally binding tax assessment is claimed prior to accountant sign-off.
                </p>
                <div className="flex justify-between pt-2 border-t border-slate-800 font-bold text-sm text-white">
                  <span>Total Amount Paid (INR):</span>
                  <span className="text-amber-400">
                    ₹{selectedInvoice.totalAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            {/* Print and Close Actions */}
            <div className="flex justify-between items-center pt-4 border-t border-slate-800">
              <span className="text-[10px] text-slate-500">
                Provisional tuition receipt. Formal tax invoice issued upon accountant classification.
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2 transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedInvoice(null)}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {resubmitOrder && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setResubmitSubmitting(true);
              setActionFeedback(null);
              try {
                const fd = new FormData();
                fd.append('orderNumber', resubmitOrder.orderNumber);
                fd.append('utrNumber', resubmitUtr.trim().toUpperCase().replace(/\s+/g, ''));
                if (resubmitFile) fd.append('screenshot', resubmitFile);
                const res = await fetch('/api/checkout/submit-upi-proof', { method: 'POST', body: fd });
                const json = await res.json();
                if (res.ok && json.success) {
                  setActionFeedback(`UTR submitted for ${resubmitOrder.orderNumber}. Awaiting Super Admin verification.`);
                  setResubmitOrder(null);
                  await fetchOrders();
                } else {
                  setActionFeedback(`Error: ${json.error || 'Could not resubmit UTR'}`);
                }
              } finally {
                setResubmitSubmitting(false);
              }
            }}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 text-slate-200 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">Submit UPI Reference ({resubmitOrder.orderNumber})</h3>
              <button type="button" onClick={() => setResubmitOrder(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Locked Payable Amount: <strong className="text-amber-400">₹{Number(resubmitOrder.finalAmount).toLocaleString('en-IN')}</strong>
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">New UPI UTR / Reference Number</label>
              <input
                type="text"
                required
                value={resubmitUtr}
                onChange={(e) => setResubmitUtr(e.target.value)}
                placeholder="10–24 character UTR"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Payment Screenshot (Optional, max 2 MB)</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setResubmitFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-400"
              />
            </div>
            <button
              type="submit"
              disabled={resubmitSubmitting}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
            >
              {resubmitSubmitting ? 'Submitting...' : 'Submit for Verification'}
            </button>
          </form>
        </div>
      )}

      {/* 3. Refund Request Modal */}
      {refundModalOrder && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 md:p-8 space-y-5 text-slate-200 relative shadow-2xl">
            <button
              onClick={() => setRefundModalOrder(null)}
              className="absolute top-5 right-5 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6" />
              <h2 className="text-lg font-bold text-white">Request Course Refund</h2>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Per PRD §8 and the Academy Refund Policy, eligible refunds are granted within 14 calendar
              days of enrollment for students who have watched less than 20% of the course content.
            </p>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Order:</span>
                <span className="font-bold text-white">{refundModalOrder.orderNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Course / Batch:</span>
                <span className="text-slate-200">{refundModalOrder.itemTitle}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Amount Paid:</span>
                <span className="font-bold text-amber-400">
                  ₹{refundModalOrder.finalAmount.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <form onSubmit={handleRefundSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Reason for Refund Request (Minimum 5 characters)
                </label>
                <textarea
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  required
                  rows={3}
                  placeholder="Please state why you wish to cancel your enrollment..."
                  className="w-full px-3.5 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRefundModalOrder(null)}
                  className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={refundSubmitting || refundReason.trim().length < 5}
                  className="px-5 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs disabled:opacity-50 transition-colors"
                >
                  {refundSubmitting ? 'Submitting...' : 'Confirm Refund Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
