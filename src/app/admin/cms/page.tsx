'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  RefreshCw,
  Lock,
  Plus,
  Pencil,
  Trash2,
  X,
  AlertTriangle,
  Star,
} from 'lucide-react';
import CmsWebsiteSectionsTab from '@/components/admin/CmsWebsiteSectionsTab';

export const dynamic = 'force-dynamic';

type CmsTab = 'faqs' | 'testimonials' | 'faculty' | 'popups' | 'sections';

const ENDPOINTS: Record<CmsTab, string> = {
  faqs: '/api/admin/super/cms/faqs',
  testimonials: '/api/admin/super/cms/testimonials',
  faculty: '/api/admin/super/cms/faculty',
  popups: '/api/admin/super/cms/popups',
  sections: '/api/admin/super/cms/sections',
};

function isSafeUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return true;
  if (val.startsWith('//')) return false;
  if (val.startsWith('/')) return true;
  try {
    const u = new URL(val);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export default function SuperAdminCmsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<CmsTab>('faqs');
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchItems = async (tab: CmsTab = activeTab) => {
    if (tab === 'sections') {
      setItems([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(ENDPOINTS[tab]);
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
        setError(json?.error || 'Failed to load CMS records.');
        return;
      }
      setItems(Array.isArray(json?.data) ? json.data : []);
    } catch {
      setError('Network error while loading CMS records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems(activeTab);
  }, [activeTab]);

  const openCreate = () => {
    setEditingItem(null);
    setFormError(null);
    if (activeTab === 'faqs') {
      setForm({ category: '', question: '', answer: '', order: 0, batchId: '', isActive: true });
    } else if (activeTab === 'testimonials') {
      setForm({ studentName: '', courseOrBatch: '', feedback: '', rating: 5, photoUrl: '', order: 0, isActive: true });
    } else if (activeTab === 'faculty') {
      setForm({ name: '', qualifications: '', experienceYears: 0, expertiseTags: '', bio: '', photoUrl: '', order: 0, isActive: true });
    } else {
      setForm({ title: '', content: '', imageUrl: '', ctaText: '', ctaLink: '', placement: 'SITEWIDE', targetAudience: '', startDate: '', endDate: '', isActive: true });
    }
    setModalOpen(true);
  };

  const openEdit = (item: any) => {
    setEditingItem(item);
    setFormError(null);
    if (activeTab === 'faculty') {
      setForm({
        ...item,
        expertiseTags: Array.isArray(item.expertiseTags) ? item.expertiseTags.join(', ') : item.expertiseTags || '',
      });
    } else if (activeTab === 'popups') {
      setForm({
        ...item,
        startDate: item.startDate ? String(item.startDate).slice(0, 16) : '',
        endDate: item.endDate ? String(item.endDate).slice(0, 16) : '',
      });
    } else {
      setForm({ ...item });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    if (form.photoUrl && !isSafeUrl(String(form.photoUrl))) {
      setFormError('Photo URL must be http(s):// or a single-slash relative path.');
      return;
    }
    if (form.imageUrl && !isSafeUrl(String(form.imageUrl))) {
      setFormError('Image URL must be http(s):// or a single-slash relative path.');
      return;
    }
    if (form.ctaLink && !isSafeUrl(String(form.ctaLink))) {
      setFormError('CTA Link must be http(s):// or a single-slash relative path.');
      return;
    }

    let payload: Record<string, any> = { ...form };
    if (editingItem?.id) payload.id = editingItem.id;

    if (activeTab === 'faqs') {
      payload.order = Number(payload.order) || 0;
      payload.batchId = payload.batchId ? String(payload.batchId).trim() : null;
    } else if (activeTab === 'testimonials') {
      payload.rating = Number(payload.rating) || 5;
      payload.order = Number(payload.order) || 0;
      payload.photoUrl = payload.photoUrl ? String(payload.photoUrl).trim() : null;
    } else if (activeTab === 'faculty') {
      payload.experienceYears = Number(payload.experienceYears) || 0;
      payload.order = Number(payload.order) || 0;
      payload.expertiseTags = String(payload.expertiseTags || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (activeTab === 'popups') {
      payload.startDate = payload.startDate ? new Date(payload.startDate).toISOString() : null;
      payload.endDate = payload.endDate ? new Date(payload.endDate).toISOString() : null;
    }

    setSubmitting(true);
    try {
      const res = await fetch(ENDPOINTS[activeTab], {
        method: editingItem ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(json?.error || 'Failed to save record.');
        return;
      }
      setModalOpen(false);
      await fetchItems(activeTab);
    } catch {
      setFormError('Network error while saving record.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (item: any) => {
    try {
      const res = await fetch(ENDPOINTS[activeTab], {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
      });
      if (res.ok) await fetchItems(activeTab);
    } catch {
      // handled on refresh
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`${ENDPOINTS[activeTab]}?id=${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setDeleteTarget(null);
        await fetchItems(activeTab);
      } else {
        const json = await res.json().catch(() => ({}));
        setError(json?.error || 'Failed to delete record.');
        setDeleteTarget(null);
      }
    } catch {
      setError('Network error while deleting record.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  if (forbidden) {
    return (
      <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#8A273D]/30 bg-white p-8 shadow-sm text-center">
          <Lock className="w-10 h-10 text-[#8A273D] mx-auto mb-3" />
          <h1 className="text-xl font-bold mb-2">Super Admin Access Required</h1>
          <p className="text-sm text-[#0F1E36]/70">
            CMS management is strictly restricted to <span className="font-semibold">SUPER_ADMIN</span> accounts.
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
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1E36]">CMS Management</h1>
            <p className="text-sm text-[#0F1E36]/65 mt-1">Manage FAQs, Testimonials, Faculty profiles, and Popups.</p>
          </div>
          {activeTab !== 'sections' ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fetchItems(activeTab)}
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-lg border border-[#0F1E36]/20 bg-white px-4 py-2 text-sm font-medium"
              >
                <RefreshCw className={`w-4 h-4 text-[#8A273D] ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-sm font-medium hover:bg-[#0F1E36]/90"
              >
                <Plus className="w-4 h-4 text-[#D4AF37]" />
                Create
              </button>
            </div>
          ) : null}
        </header>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {(['faqs', 'testimonials', 'faculty', 'popups', 'sections'] as CmsTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wide border transition ${
                activeTab === tab
                  ? 'bg-[#0F1E36] text-[#FAF7F0] border-[#0F1E36]'
                  : 'bg-white text-[#0F1E36] border-[#D4AF37]/40 hover:border-[#D4AF37]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {activeTab === 'sections' ? (
          <CmsWebsiteSectionsTab />
        ) : error ? (
          <div className="rounded-xl border border-[#8A273D]/30 bg-white p-5 text-sm text-[#8A273D]">{error}</div>
        ) : loading ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            Loading {activeTab}…
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            No {activeTab} records found.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4"
              >
                <div className="space-y-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#0F1E36]">
                      {item.question || item.studentName || item.name || item.title}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        item.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'
                      }`}
                    >
                      {item.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  {activeTab === 'faqs' ? (
                    <>
                      <p className="text-xs text-[#8A273D] font-medium">Category: {item.category} · Order: {item.order}</p>
                      <p className="text-xs text-[#0F1E36]/75">{item.answer}</p>
                    </>
                  ) : null}
                  {activeTab === 'testimonials' ? (
                    <>
                      <p className="text-xs text-[#8A273D] font-medium flex items-center gap-1">
                        {item.courseOrBatch} · <Star className="w-3.5 h-3.5 fill-[#D4AF37] text-[#D4AF37]" /> {item.rating}/5
                      </p>
                      <p className="text-xs text-[#0F1E36]/75">{item.feedback}</p>
                    </>
                  ) : null}
                  {activeTab === 'faculty' ? (
                    <>
                      <p className="text-xs text-[#8A273D] font-medium">
                        {item.qualifications} · {item.experienceYears} yrs · Order: {item.order}
                      </p>
                      <p className="text-xs text-[#0F1E36]/75">{item.bio}</p>
                    </>
                  ) : null}
                  {activeTab === 'popups' ? (
                    <>
                      <p className="text-xs text-[#8A273D] font-medium">
                        Placement: {item.placement} {item.targetAudience ? `· Audience: ${item.targetAudience}` : ''}
                      </p>
                      <p className="text-xs text-[#0F1E36]/75">{item.content}</p>
                    </>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(item)}
                    className="rounded-lg border border-[#0F1E36]/20 px-3 py-1.5 text-xs font-medium hover:border-[#D4AF37]"
                  >
                    {item.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#0F1E36]/20 px-3 py-1.5 text-xs font-medium hover:border-[#D4AF37]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#8A273D]/30 px-3 py-1.5 text-xs font-medium text-[#8A273D] hover:bg-[#8A273D]/5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-lg w-full max-h-[85vh] overflow-y-auto rounded-2xl bg-white border border-[#D4AF37]/40 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#0F1E36]">
                {editingItem ? `Edit ${activeTab}` : `Create ${activeTab}`}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-[#0F1E36]/60">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              {activeTab === 'faqs' ? (
                <>
                  <input required placeholder="Category" value={form.category || ''} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input required placeholder="Question" value={form.question || ''} onChange={(e) => setForm({ ...form, question: e.target.value })} className="w-full rounded-lg border p-2" />
                  <textarea required rows={3} placeholder="Answer" value={form.answer || ''} onChange={(e) => setForm({ ...form, answer: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input type="number" placeholder="Order" value={form.order ?? 0} onChange={(e) => setForm({ ...form, order: e.target.value })} className="w-full rounded-lg border p-2" />
                </>
              ) : null}

              {activeTab === 'testimonials' ? (
                <>
                  <input required placeholder="Student Name" value={form.studentName || ''} onChange={(e) => setForm({ ...form, studentName: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input required placeholder="Course or Batch" value={form.courseOrBatch || ''} onChange={(e) => setForm({ ...form, courseOrBatch: e.target.value })} className="w-full rounded-lg border p-2" />
                  <textarea required rows={3} placeholder="Feedback" value={form.feedback || ''} onChange={(e) => setForm({ ...form, feedback: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input type="number" min={1} max={5} placeholder="Rating (1-5)" value={form.rating ?? 5} onChange={(e) => setForm({ ...form, rating: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input placeholder="Photo URL (optional)" value={form.photoUrl || ''} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} className="w-full rounded-lg border p-2" />
                </>
              ) : null}

              {activeTab === 'faculty' ? (
                <>
                  <input required placeholder="Name" value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input required placeholder="Qualifications" value={form.qualifications || ''} onChange={(e) => setForm({ ...form, qualifications: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input type="number" placeholder="Experience Years" value={form.experienceYears ?? 0} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input placeholder="Expertise Tags (comma-separated)" value={form.expertiseTags || ''} onChange={(e) => setForm({ ...form, expertiseTags: e.target.value })} className="w-full rounded-lg border p-2" />
                  <textarea placeholder="Bio" rows={3} value={form.bio || ''} onChange={(e) => setForm({ ...form, bio: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input placeholder="Photo URL (optional)" value={form.photoUrl || ''} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} className="w-full rounded-lg border p-2" />
                </>
              ) : null}

              {activeTab === 'popups' ? (
                <>
                  <input required placeholder="Title" value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-lg border p-2" />
                  <textarea required rows={3} placeholder="Content" value={form.content || ''} onChange={(e) => setForm({ ...form, content: e.target.value })} className="w-full rounded-lg border p-2" />
                  <select value={form.placement || 'SITEWIDE'} onChange={(e) => setForm({ ...form, placement: e.target.value })} className="w-full rounded-lg border p-2 bg-white">
                    <option value="SITEWIDE">SITEWIDE</option>
                    <option value="HOMEPAGE">HOMEPAGE</option>
                    <option value="SELECTED_PAGES">SELECTED_PAGES</option>
                  </select>
                  <input placeholder="Image URL (optional)" value={form.imageUrl || ''} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input placeholder="CTA Text (optional)" value={form.ctaText || ''} onChange={(e) => setForm({ ...form, ctaText: e.target.value })} className="w-full rounded-lg border p-2" />
                  <input placeholder="CTA Link (optional)" value={form.ctaLink || ''} onChange={(e) => setForm({ ...form, ctaLink: e.target.value })} className="w-full rounded-lg border p-2" />
                </>
              ) : null}

              {formError ? <p className="text-[#8A273D] font-medium">{formError}</p> : null}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border px-4 py-2">
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 disabled:opacity-60">
                  {submitting ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Permanent Delete Confirmation Modal */}
      {deleteTarget ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white border border-[#8A273D]/40 p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-[#8A273D] font-bold">
              <AlertTriangle className="w-5 h-5" />
              <h2>Confirm Permanent Deletion</h2>
            </div>
            <p className="text-xs text-[#0F1E36]/80">
              This action <strong>permanently deletes</strong> the selected record and <strong>cannot be undone</strong>.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting} className="rounded-lg border px-4 py-2 text-xs">
                Cancel
              </button>
              <button type="button" onClick={handleDelete} disabled={deleting} className="rounded-lg bg-[#8A273D] text-white px-4 py-2 text-xs disabled:opacity-60">
                {deleting ? 'Deleting…' : 'Permanently Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
