'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, RefreshCw, Lock, Plus, Pencil, Trash2, X, AlertTriangle } from 'lucide-react';
import LearningOutcomesBuilder from '@/components/admin/LearningOutcomesBuilder';

export const dynamic = 'force-dynamic';

export default function SuperAdminCoursesPage() {
  const router = useRouter();
  const [courses, setCourses] = useState<any[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [form, setForm] = useState<Record<string, any>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchCourses = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/super/courses');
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
        setError(json?.error || 'Failed to load courses.');
        return;
      }
      setCourses(Array.isArray(json?.courses) ? json.courses : []);
      setCategories(Array.isArray(json?.categories) ? json.categories : []);
    } catch {
      setError('Network error while loading courses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCourses();
  }, []);

  const toSlug = (val: string) =>
    val
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');

  const openCreate = () => {
    setEditing(null);
    setSlugManuallyEdited(false);
    setFormError(null);
    setForm({
      title: '',
      slug: '',
      description: '',
      categoryId: categories[0]?.id || '',
      basePrice: '0',
      enableDiscount: false,
      discountedPrice: '',
      validityType: 'LIFETIME',
      customDays: '',
      bannerUrl: '',
      learningOutcomes: [],
      isPublished: false,
    });
    setModalOpen(true);
  };

  const openEdit = (c: any) => {
    setEditing(c);
    setSlugManuallyEdited(true);
    setFormError(null);
    const hasDiscount = c.discountedPrice !== null && c.discountedPrice !== undefined;
    setForm({
      title: c.title || '',
      slug: c.slug || '',
      description: c.description || '',
      categoryId: c.categoryId || '',
      basePrice: String(c.basePrice ?? '0'),
      enableDiscount: hasDiscount,
      discountedPrice: hasDiscount ? String(c.discountedPrice) : '',
      validityType: c.validityType || 'LIFETIME',
      customDays: c.customDays ? String(c.customDays) : '',
      bannerUrl: c.bannerUrl || '',
      learningOutcomes: Array.isArray(c.learningOutcomes) ? c.learningOutcomes : [],
      isPublished: Boolean(c.isPublished),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const title = String(form.title || '').trim();
    const slug = String(form.slug || '').trim();
    const description = String(form.description || '').trim();
    const categoryId = String(form.categoryId || '').trim();
    const basePrice = Number(form.basePrice);
    const enableDiscount = Boolean(form.enableDiscount);
    const discountedPrice = enableDiscount ? Number(form.discountedPrice) : null;
    const validityType = String(form.validityType || 'LIFETIME');
    const customDays = validityType === 'CUSTOM_DAYS' ? Number(form.customDays) : null;
    const bannerUrl = String(form.bannerUrl || '').trim() || null;

    if (!title) return setFormError('Course Title is required.');
    if (!slug) return setFormError('Slug is required.');
    if (!categoryId) return setFormError('Please select a Category.');
    if (!description) return setFormError('Short Description is required.');
    if (Number.isNaN(basePrice) || basePrice < 0) return setFormError('Base Price must be 0 or greater.');
    if (enableDiscount && (form.discountedPrice === '' || Number.isNaN(discountedPrice!) || discountedPrice! < 0 || discountedPrice! > basePrice)) {
      return setFormError('Discounted Price must be between 0 and Base Price.');
    }
    if (validityType === 'CUSTOM_DAYS' && (!customDays || !Number.isInteger(customDays) || customDays < 1)) {
      return setFormError('Custom access duration must be a whole number of at least 1 day.');
    }

    setSubmitting(true);
    try {
      const url = editing ? `/api/admin/super/courses/${encodeURIComponent(editing.id)}` : '/api/admin/super/courses';
      const res = await fetch(url, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          slug,
          description,
          categoryId,
          basePrice,
          discountedPrice,
          validityType,
          customDays,
          bannerUrl,
          learningOutcomes: (Array.isArray(form.learningOutcomes) ? form.learningOutcomes : []).map((s: string) => s.trim()).filter(Boolean),
          isPublished: Boolean(form.isPublished),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(json?.error || 'Failed to save course.');
        return;
      }
      setModalOpen(false);
      await fetchCourses();
    } catch {
      setFormError('Network error while saving course.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/super/courses/${encodeURIComponent(deleteTarget.id)}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error || 'Failed to delete course.');
      } else {
        await fetchCourses();
      }
      setDeleteTarget(null);
    } catch {
      setError('Network error while deleting course.');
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
          <p className="text-sm text-[#0F1E36]/70">Course management is restricted to SUPER_ADMIN accounts.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#D4AF37]/30 pb-5">
          <div>
            <Link href="/admin" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A273D] hover:underline mb-2">
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Super Admin Dashboard
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold">Course Management</h1>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={fetchCourses} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-[#0F1E36]/20 bg-white px-4 py-2 text-sm font-medium">
              <RefreshCw className={`w-4 h-4 text-[#8A273D] ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button type="button" onClick={openCreate} className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-sm font-medium">
              <Plus className="w-4 h-4 text-[#D4AF37]" />
              Create Course
            </button>
          </div>
        </header>

        {error ? <div className="rounded-xl border border-[#8A273D]/30 bg-white p-4 text-sm text-[#8A273D]">{error}</div> : null}

        {loading ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">Loading courses…</div>
        ) : courses.length === 0 ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">No courses found.</div>
        ) : (
          <div className="space-y-3">
            {courses.map((c) => (
              <div key={c.id} className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="space-y-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{c.title}</span>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${c.isPublished ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'}`}>
                      {c.isPublished ? 'Published' : 'Draft'}
                    </span>
                  </div>
                  <p className="text-xs text-[#0F1E36]/70">
                    Slug: {c.slug} · Category: {c.category?.name || c.categoryId} · Price: ₹{Number(c.basePrice || 0).toLocaleString('en-IN')}
                  </p>
                  <p className="text-xs text-[#0F1E36]/60">
                    Subjects: {c._count?.subjects ?? 0} · Orders: {c._count?.orders ?? 0} · Entitlements: {c._count?.entitlements ?? 0}
                  </p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button type="button" onClick={() => openEdit(c)} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium">
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button type="button" onClick={() => setDeleteTarget(c)} className="inline-flex items-center gap-1 rounded-lg border border-[#8A273D]/30 px-3 py-1.5 text-xs font-medium text-[#8A273D]">
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="max-w-3xl w-full rounded-2xl bg-white border border-[#D4AF37]/40 p-6 shadow-xl space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{editing ? 'Edit Course' : 'Create Course'}</h2>
              <button type="button" onClick={() => setModalOpen(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <form onSubmit={handleSave} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">Course Title *</label>
                  <input
                    required
                    placeholder="e.g. Complete Full-Stack Web Development"
                    value={form.title || ''}
                    onChange={(e) => {
                      const nextTitle = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        title: nextTitle,
                        slug: !editing && !slugManuallyEdited ? toSlug(nextTitle) : prev.slug,
                      }));
                    }}
                    className="w-full rounded-lg border p-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Slug *</label>
                  <input
                    required
                    placeholder="complete-full-stack-web-development"
                    value={form.slug || ''}
                    onChange={(e) => {
                      setSlugManuallyEdited(true);
                      setForm({ ...form, slug: toSlug(e.target.value) });
                    }}
                    className="w-full rounded-lg border p-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Category *</label>
                  <select
                    required
                    value={form.categoryId || ''}
                    onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                    className="w-full rounded-lg border p-2 bg-white"
                  >
                    <option value="">Select a category...</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Short Description *</label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Brief overview of what students will learn..."
                    value={form.description || ''}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full rounded-lg border p-2"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Base Price (₹) *</label>
                    <input
                      required
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.basePrice ?? '0'}
                      onChange={(e) => setForm({ ...form, basePrice: e.target.value })}
                      className="w-full rounded-lg border p-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Course Access Duration *</label>
                    <select
                      value={form.validityType || 'LIFETIME'}
                      onChange={(e) => setForm({ ...form, validityType: e.target.value })}
                      className="w-full rounded-lg border p-2 bg-white"
                    >
                      <option value="DAYS_30">30 Days</option>
                      <option value="MONTHS_3">3 Months</option>
                      <option value="MONTHS_6">6 Months</option>
                      <option value="YEAR_1">1 Year</option>
                      <option value="LIFETIME">Lifetime</option>
                      <option value="CUSTOM_DAYS">Custom Days</option>
                    </select>
                  </div>
                </div>
                {form.validityType === 'CUSTOM_DAYS' ? (
                  <div>
                    <label className="block font-semibold mb-1">Custom Days *</label>
                    <input
                      required
                      type="number"
                      min={1}
                      step="1"
                      placeholder="e.g. 120"
                      value={form.customDays || ''}
                      onChange={(e) => setForm({ ...form, customDays: e.target.value })}
                      className="w-full rounded-lg border p-2"
                    />
                  </div>
                ) : null}
                <div className="space-y-2">
                  <label className="flex items-center gap-2 font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(form.enableDiscount)}
                      onChange={(e) => setForm({ ...form, enableDiscount: e.target.checked })}
                    />
                    <span>Enable Discount</span>
                  </label>
                  {form.enableDiscount ? (
                    <div>
                      <label className="block font-semibold mb-1">Discounted Price (₹) *</label>
                      <input
                        required
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        value={form.discountedPrice || ''}
                        onChange={(e) => setForm({ ...form, discountedPrice: e.target.value })}
                        className="w-full rounded-lg border p-2"
                      />
                    </div>
                  ) : null}
                </div>
                <div>
                  <label className="block font-semibold mb-1">Course Thumbnail / Image URL</label>
                  <input
                    placeholder="https://... or /images/..."
                    value={form.bannerUrl || ''}
                    onChange={(e) => setForm({ ...form, bannerUrl: e.target.value })}
                    className="w-full rounded-lg border p-2"
                  />
                </div>
                <LearningOutcomesBuilder
                  value={Array.isArray(form.learningOutcomes) ? form.learningOutcomes : []}
                  onChange={(next) => setForm({ ...form, learningOutcomes: next })}
                />
                <label className="flex items-center gap-2 font-semibold pt-1">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isPublished)}
                    onChange={(e) => setForm({ ...form, isPublished: e.target.checked })}
                  />
                  <span>Published (visible to students)</span>
                </label>
                {formError ? <p className="text-[#8A273D] font-medium">{formError}</p> : null}
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border px-4 py-2">Cancel</button>
                  <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2">{submitting ? 'Saving…' : 'Save'}</button>
                </div>
              </form>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#0F1E36]/70 uppercase tracking-wider">Student-Facing Card Preview</p>
                <div className="rounded-xl border border-[#D4AF37]/40 bg-[#FAF7F0] overflow-hidden shadow-sm">
                  <div className="h-36 bg-[#0F1E36]/10 flex items-center justify-center overflow-hidden">
                    {form.bannerUrl ? (
                      <img src={form.bannerUrl} alt="Course thumbnail preview" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xs text-[#0F1E36]/50">Course Thumbnail Preview</span>
                    )}
                  </div>
                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#0F1E36] font-semibold">
                        {categories.find((c) => c.id === form.categoryId)?.name || 'Category'}
                      </span>
                      <span className="font-medium text-[#0F1E36]/70">
                        {form.isPublished ? 'Published' : 'Draft'}
                      </span>
                    </div>
                    <h3 className="font-bold text-sm text-[#0F1E36] line-clamp-2">
                      {form.title || 'Course Title'}
                    </h3>
                    <p className="text-xs text-[#0F1E36]/75 line-clamp-2">
                      {form.description || 'Short description will appear here.'}
                    </p>
                    <div className="pt-2 flex items-baseline gap-2">
                      {form.enableDiscount && form.discountedPrice !== '' ? (
                        <>
                          <span className="text-base font-bold text-[#0F1E36]">₹{Number(form.discountedPrice || 0)}</span>
                          <span className="text-xs line-through text-[#0F1E36]/50">₹{Number(form.basePrice || 0)}</span>
                        </>
                      ) : (
                        <span className="text-base font-bold text-[#0F1E36]">₹{Number(form.basePrice || 0)}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {deleteTarget ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white border border-[#8A273D]/40 p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-[#8A273D] font-bold">
              <AlertTriangle className="w-5 h-5" />
              <h2>Move Course to Recycle Bin?</h2>
            </div>
            <p className="text-xs text-[#0F1E36]/80">Course <strong>{deleteTarget.title}</strong> will be soft-deleted (30-day retention).</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting} className="rounded-lg border px-4 py-2 text-xs">Cancel</button>
              <button type="button" onClick={handleDelete} disabled={deleting} className="rounded-lg bg-[#8A273D] text-white px-4 py-2 text-xs">{deleting ? 'Deleting…' : 'Confirm Delete'}</button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
