'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Lock, User, BookOpen, CreditCard, FileText, Activity, HelpCircle, Pencil, Printer, X } from 'lucide-react';

export const dynamic = 'force-dynamic';

type TabKey = 'personal' | 'enrolments' | 'orders' | 'invoices' | 'activity' | 'support';

export default function SuperAdminStudentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [student, setStudent] = useState<any | null>(null);
  const [activity, setActivity] = useState<any | null>(null);
  const [tab, setTab] = useState<TabKey>('personal');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, any>>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/admin/super/students/${encodeURIComponent(params.id)}`, { cache: 'no-store' });
        if (res.status === 401) {
          router.replace('/admin/login');
          return;
        }
        if (res.status === 403) {
          setForbidden(true);
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || 'Failed to load student profile.');
          return;
        }
        setStudent(data.student);
        setActivity(data.learningActivity);
      } catch {
        setError('Network error while loading student profile.');
      } finally {
        setLoading(false);
      }
    }
    if (params?.id) load();
  }, [params?.id, router]);

  const openEdit = () => {
    if (!student) return;
    setEditError(null);
    setEditSuccess(null);
    setEditForm({
      name: student.name || '',
      mobile: student.studentProfile?.mobile || '',
      dob: student.studentProfile?.dob ? String(student.studentProfile.dob).slice(0, 10) : '',
      classOrQualification: student.studentProfile?.classOrQualification || '',
      city: student.studentProfile?.city || '',
      state: student.studentProfile?.state || '',
      pincode: student.studentProfile?.pincode || '',
      addressLine: student.studentProfile?.addressLine || '',
      isActive: Boolean(student.isActive),
    });
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !student) return;
    setEditError(null);
    setEditSuccess(null);

    const name = String(editForm.name || '').trim();
    const mobile = String(editForm.mobile || '').trim();
    if (name.length < 2) return setEditError('Full name is required (at least 2 characters).');
    if (mobile && !/^\+?[0-9]{10,15}$/.test(mobile)) return setEditError('Mobile number must be 10–15 digits.');

    setSaving(true);
    try {
      const res = await fetch(`/api/admin/super/students/${encodeURIComponent(student.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(json?.error || 'Failed to update student profile.');
        return;
      }
      setEditOpen(false);
      setEditSuccess('Student profile updated successfully.');
      const refreshRes = await fetch(`/api/admin/super/students/${encodeURIComponent(student.id)}`, { cache: 'no-store' });
      const refreshJson = await refreshRes.json().catch(() => ({}));
      if (refreshRes.ok && refreshJson.student) {
        setStudent(refreshJson.student);
      }
    } catch {
      setEditError('Network error while updating student profile.');
    } finally {
      setSaving(false);
    }
  };

  if (forbidden) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#FAF7F0] border border-[#8A273D]/30 p-8 text-center text-[#0F1E36]">
          <Lock className="w-10 h-10 text-[#8A273D] mx-auto mb-3" />
          <h1 className="text-lg font-bold">Super Admin Access Required</h1>
        </div>
      </div>
    );
  }

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'personal', label: 'Personal Info', icon: User },
    { key: 'enrolments', label: 'Enrolments', icon: BookOpen },
    { key: 'orders', label: 'Orders & Payments', icon: CreditCard },
    { key: 'invoices', label: 'Invoices & Refunds', icon: FileText },
    { key: 'activity', label: 'Learning Activity', icon: Activity },
    { key: 'support', label: 'Support History', icon: HelpCircle },
  ];

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8 rounded-2xl">
      <div className="max-w-6xl mx-auto space-y-6">
        <Link href="/admin/students" className="print:hidden inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1E36]/75 hover:text-[#0F1E36]">
          <ArrowLeft className="w-4 h-4" /> Back to Student Directory
        </Link>

        {loading ? (
          <div className="h-48 rounded-2xl bg-white border border-[#D4AF37]/30 animate-pulse" />
        ) : error || !student ? (
          <div className="rounded-xl bg-[#8A273D]/10 border border-[#8A273D]/30 p-4 text-xs text-[#8A273D] font-medium">
            {error || 'Student not found.'}
          </div>
        ) : (
          <>
            <div className="rounded-2xl bg-white border border-[#D4AF37]/40 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">{student.name}</h1>
                <p className="text-sm text-[#0F1E36]/75">{student.email}</p>
                <p className="text-xs font-mono text-[#0F1E36]/50 mt-1">ID: {student.id}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold ${
                    student.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-[#8A273D]/15 text-[#8A273D]'
                  }`}
                >
                  {student.isActive ? 'Active Account' : 'Inactive Account'}
                </span>
                <button
                  type="button"
                  onClick={openEdit}
                  className="print:hidden inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-3 py-1.5 text-xs font-semibold hover:bg-[#0F1E36]/90"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit Profile
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="print:hidden inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/50 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-[#FAF7F0]"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Profile
                </button>
              </div>
            </div>

            {editSuccess ? (
              <div className="print:hidden rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-medium text-emerald-800">
                {editSuccess}
              </div>
            ) : null}

            {/* Print-only Academy Header & Summary */}
            <div className="hidden print:block rounded-xl border border-[#0F1E36]/20 p-4 space-y-2 text-xs">
              <div className="font-bold text-base">M KAI² TECH ACADEMY — Student Profile</div>
              <div>Generated: {new Date().toLocaleString()}</div>
              <div>Phone: {student.studentProfile?.mobile || '—'} • City/State: {[student.studentProfile?.city, student.studentProfile?.state].filter(Boolean).join(', ') || '—'}</div>
              <div>Active Enrolments: {student.entitlements?.filter((e: any) => e.isActive).length ?? 0}</div>
            </div>

            <div className="print:hidden flex flex-wrap gap-2">
              {tabs.map((t) => {
                const Icon = t.icon;
                const active = tab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setTab(t.key)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-[#0F1E36] text-[#FAF7F0] border-[#0F1E36]'
                        : 'bg-white text-[#0F1E36] border-[#D4AF37]/30 hover:bg-[#FAF7F0]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl bg-white border border-[#D4AF37]/30 p-6 text-xs">
              {tab === 'personal' && (
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div><dt className="text-[#0F1E36]/60">Full Name</dt><dd className="font-semibold mt-0.5">{student.name}</dd></div>
                  <div><dt className="text-[#0F1E36]/60">Email</dt><dd className="font-semibold mt-0.5">{student.email}</dd></div>
                  <div><dt className="text-[#0F1E36]/60">Phone</dt><dd className="font-semibold mt-0.5">{student.studentProfile?.mobile || '—'}</dd></div>
                  <div><dt className="text-[#0F1E36]/60">Registered</dt><dd className="font-semibold mt-0.5">{new Date(student.createdAt).toLocaleString()}</dd></div>
                  <div><dt className="text-[#0F1E36]/60">City / State</dt><dd className="font-semibold mt-0.5">{[student.studentProfile?.city, student.studentProfile?.state].filter(Boolean).join(', ') || '—'}</dd></div>
                  <div><dt className="text-[#0F1E36]/60">Referral Code</dt><dd className="font-mono font-semibold mt-0.5">{student.studentProfile?.referralCode || '—'}</dd></div>
                </dl>
              )}

              {tab === 'enrolments' && (
                student.entitlements?.length ? (
                  <div className="space-y-3">
                    {student.entitlements.map((e: any) => (
                      <div key={e.id} className="rounded-xl border border-[#0F1E36]/10 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <div className="font-bold">{e.course?.title || e.batch?.name || 'Enrolment'}</div>
                          <div className="text-[#0F1E36]/60">Granted: {new Date(e.startsAt).toLocaleDateString()} {e.expiresAt ? `• Expires: ${new Date(e.expiresAt).toLocaleDateString()}` : '• Lifetime'}</div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full font-semibold self-start ${e.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
                          {e.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-[#0F1E36]/60">No enrolments recorded.</p>
              )}

              {tab === 'orders' && (
                student.orders?.length ? (
                  <div className="space-y-3">
                    {student.orders.map((o: any) => (
                      <div key={o.id} className="rounded-xl border border-[#0F1E36]/10 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <div className="font-bold">{o.orderNumber} — {o.course?.title || o.batch?.name || 'Order'}</div>
                          <div className="text-[#0F1E36]/60">₹{Number(o.finalAmount)} • {o.paymentGateway} • {new Date(o.createdAt).toLocaleDateString()}</div>
                        </div>
                        <span className="font-semibold">{o.status}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-[#0F1E36]/60">No orders recorded.</p>
              )}

              {tab === 'invoices' && (
                <div className="space-y-3">
                  {student.orders?.some((o: any) => o.invoice || o.refund) ? (
                    student.orders.map((o: any) => (
                      <div key={o.id} className="rounded-xl border border-[#0F1E36]/10 p-3 space-y-1">
                        {o.invoice ? <div className="font-bold">Invoice: {o.invoice.invoiceNumber} (₹{Number(o.invoice.totalAmount)})</div> : null}
                        {o.refund ? (
                          <div className="text-[#8A273D]">Refund: ₹{Number(o.refund.amount)} — {o.refund.status} ({o.refund.reason})</div>
                        ) : null}
                      </div>
                    ))
                  ) : <p className="text-[#0F1E36]/60">No invoices or refunds recorded.</p>}
                </div>
              )}

              {tab === 'activity' && (
                <div className="space-y-4">
                  <div className="flex gap-6">
                    <div><span className="text-[#0F1E36]/60">Tracked Lectures:</span> <strong>{activity?.totalTracked ?? 0}</strong></div>
                    <div><span className="text-[#0F1E36]/60">Completed Lectures:</span> <strong>{activity?.completedLectures ?? 0}</strong></div>
                  </div>
                  {activity?.recentProgress?.length ? (
                    <div className="space-y-2">
                      {activity.recentProgress.map((p: any) => (
                        <div key={p.id} className="rounded-lg border border-[#0F1E36]/10 p-2.5 flex justify-between">
                          <span className="font-medium">{p.lecture?.title || 'Lecture'}</span>
                          <span>{p.isCompleted ? 'Completed' : `${p.lastPositionSec}s`}</span>
                        </div>
                      ))}
                    </div>
                  ) : <p className="text-[#0F1E36]/60">No learning activity recorded yet.</p>}
                </div>
              )}

              {tab === 'support' && (
                student.ticketsRaised?.length ? (
                  <div className="space-y-2">
                    {student.ticketsRaised.map((t: any) => (
                      <div key={t.id} className="rounded-lg border border-[#0F1E36]/10 p-3 flex justify-between">
                        <div>
                          <div className="font-bold">{t.subject}</div>
                          <div className="text-[#0F1E36]/60">Updated: {new Date(t.updatedAt).toLocaleDateString()}</div>
                        </div>
                        <span className="font-semibold">{t.status}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-[#0F1E36]/60">No support tickets raised.</p>
              )}
            </div>

            {editOpen ? (
              <div className="print:hidden fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
                <div className="max-w-lg w-full rounded-2xl bg-white border border-[#D4AF37]/40 p-6 shadow-xl space-y-4 my-8">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold">Edit Student Profile</h2>
                    <button type="button" onClick={() => setEditOpen(false)}><X className="w-5 h-5" /></button>
                  </div>
                  <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
                    <div>
                      <label className="block font-semibold mb-1">Full Name *</label>
                      <input required value={editForm.name || ''} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="w-full rounded-lg border p-2" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold mb-1">Mobile Number</label>
                        <input placeholder="10-15 digits" value={editForm.mobile || ''} onChange={(e) => setEditForm({ ...editForm, mobile: e.target.value })} className="w-full rounded-lg border p-2" />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Date of Birth</label>
                        <input type="date" value={editForm.dob || ''} onChange={(e) => setEditForm({ ...editForm, dob: e.target.value })} className="w-full rounded-lg border p-2" />
                      </div>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Class / Qualification</label>
                      <input value={editForm.classOrQualification || ''} onChange={(e) => setEditForm({ ...editForm, classOrQualification: e.target.value })} className="w-full rounded-lg border p-2" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold mb-1">City</label>
                        <input value={editForm.city || ''} onChange={(e) => setEditForm({ ...editForm, city: e.target.value })} className="w-full rounded-lg border p-2" />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">State</label>
                        <input value={editForm.state || ''} onChange={(e) => setEditForm({ ...editForm, state: e.target.value })} className="w-full rounded-lg border p-2" />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Pincode</label>
                        <input value={editForm.pincode || ''} onChange={(e) => setEditForm({ ...editForm, pincode: e.target.value })} className="w-full rounded-lg border p-2" />
                      </div>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Address</label>
                      <textarea rows={2} value={editForm.addressLine || ''} onChange={(e) => setEditForm({ ...editForm, addressLine: e.target.value })} className="w-full rounded-lg border p-2" />
                    </div>
                    <label className="flex items-center gap-2 font-semibold">
                      <input type="checkbox" checked={Boolean(editForm.isActive)} onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })} />
                      <span>Active Account</span>
                    </label>
                    {editError ? <p className="text-[#8A273D] font-medium">{editError}</p> : null}
                    <div className="flex justify-end gap-2 pt-2">
                      <button type="button" onClick={() => setEditOpen(false)} className="rounded-lg border px-4 py-2">Cancel</button>
                      <button type="submit" disabled={saving} className="rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2">{saving ? 'Saving…' : 'Save Changes'}</button>
                    </div>
                  </form>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}
