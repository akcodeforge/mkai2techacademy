'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  RefreshCw,
  Lock,
  BookOpen,
  Video,
  FileText,
  Plus,
  Pencil,
  Trash2,
  X,
  AlertTriangle,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

type CurriculumEntity = 'Subject' | 'Chapter' | 'Topic' | 'Lecture' | 'Material';

export default function BatchCurriculumContentPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const batchId = typeof params?.id === 'string' ? params.id : '';

  const [batch, setBatch] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState<'create' | 'edit'>('create');
  const [entityType, setEntityType] = useState<CurriculumEntity>('Subject');
  const [parentId, setParentId] = useState('');
  const [editingId, setEditingId] = useState('');
  const [form, setForm] = useState<Record<string, any>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{ entityType: CurriculumEntity; id: string; label: string } | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const fetchContent = async () => {
    if (!batchId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/batch/${encodeURIComponent(batchId)}/content`);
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
        setError(json?.error || 'Failed to load batch curriculum.');
        return;
      }
      setBatch(json?.batch || json?.data || json);
    } catch {
      setError('Network error while loading batch curriculum.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchContent();
  }, [batchId]);

  const openCreate = (type: CurriculumEntity, pId = '') => {
    setMode('create');
    setEntityType(type);
    setParentId(pId);
    setEditingId('');
    setFormError(null);
    setForm({ title: '', order: 0, videoId: '', durationSec: 0, isPublished: true, fileUrl: '', fileSizeMb: 0 });
    setModalOpen(true);
  };

  const openEdit = (type: CurriculumEntity, item: any) => {
    setMode('edit');
    setEntityType(type);
    setEditingId(item.id);
    setFormError(null);
    setForm({
      title: item.title || '',
      order: item.order ?? 0,
      isPublished: Boolean(item.isPublished),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);
    setSuccessMsg(null);

    try {
      const url = `/api/admin/batch/${encodeURIComponent(batchId)}/curriculum`;
      const payload: Record<string, any> = {
        entityType,
        title: form.title,
        order: Number(form.order) || 0,
      };

      if (mode === 'create') {
        if (entityType === 'Chapter') payload.subjectId = parentId;
        if (entityType === 'Topic') payload.chapterId = parentId;
        if (entityType === 'Lecture') {
          payload.topicId = parentId;
          payload.videoId = form.videoId || 'pending';
          payload.durationSec = Number(form.durationSec) || 0;
          payload.isPublished = Boolean(form.isPublished);
        }
        if (entityType === 'Material') {
          payload.lectureId = parentId;
          payload.fileUrl = form.fileUrl;
          payload.fileSizeMb = Number(form.fileSizeMb) || 0;
        }
      } else {
        payload.entityId = editingId;
        if (entityType === 'Lecture') payload.isPublished = Boolean(form.isPublished);
      }

      const res = await fetch(url, {
        method: mode === 'create' ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(json?.error || `Failed to ${mode} ${entityType}.`);
        return;
      }
      setModalOpen(false);
      setSuccessMsg(`${entityType} ${mode === 'create' ? 'created' : 'updated'} successfully.`);
      await fetchContent();
    } catch {
      setFormError('Network error while saving curriculum item.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const url = `/api/admin/batch/${encodeURIComponent(batchId)}/curriculum?entityType=${encodeURIComponent(
        deleteTarget.entityType
      )}&entityId=${encodeURIComponent(deleteTarget.id)}`;
      const res = await fetch(url, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error || `Failed to delete ${deleteTarget.entityType}.`);
      } else {
        setSuccessMsg(json?.message || `${deleteTarget.entityType} deleted.`);
        await fetchContent();
      }
      setDeleteTarget(null);
    } catch {
      setError('Network error while deleting curriculum item.');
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
          <h1 className="text-xl font-bold mb-2">Batch Access Denied</h1>
          <p className="text-sm text-[#0F1E36]/70">You are not assigned to manage this batch.</p>
        </div>
      </main>
    );
  }

  const subjects = Array.isArray(batch?.subjects) ? batch.subjects : [];

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#D4AF37]/30 pb-5">
          <div>
            <Link href="/admin/batches" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A273D] hover:underline mb-2">
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Batches
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold">{batch?.name || 'Batch Curriculum'}</h1>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={fetchContent} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-[#0F1E36]/20 bg-white px-4 py-2 text-sm font-medium">
              <RefreshCw className={`w-4 h-4 text-[#8A273D] ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button type="button" onClick={() => openCreate('Subject')} className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-sm font-medium">
              <Plus className="w-4 h-4 text-[#D4AF37]" />
              Add Subject
            </button>
          </div>
        </header>

        {successMsg ? <div className="rounded-xl border border-emerald-700/20 bg-emerald-50 p-4 text-sm text-emerald-900">{successMsg}</div> : null}
        {error ? <div className="rounded-xl border border-[#8A273D]/30 bg-white p-4 text-sm text-[#8A273D]">{error}</div> : null}

        {loading ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">Loading curriculum…</div>
        ) : subjects.length === 0 ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">No subjects found for this batch.</div>
        ) : (
          <div className="space-y-4">
            {subjects.map((sub: any) => (
              <section key={sub.id} className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-base">
                    <BookOpen className="w-4 h-4 text-[#8A273D]" />
                    <span>{sub.title}</span>
                  </div>
                  <div className="flex gap-2 text-xs">
                    <button type="button" onClick={() => openCreate('Chapter', sub.id)} className="rounded border px-2.5 py-1">+ Chapter</button>
                    <button type="button" onClick={() => openEdit('Subject', sub)} className="rounded border px-2 py-1"><Pencil className="w-3 h-3" /></button>
                    <button type="button" onClick={() => setDeleteTarget({ entityType: 'Subject', id: sub.id, label: sub.title })} className="rounded border border-[#8A273D]/30 text-[#8A273D] px-2 py-1"><Trash2 className="w-3 h-3" /></button>
                  </div>
                </div>

                {(sub.chapters || []).map((ch: any) => (
                  <div key={ch.id} className="ml-4 border-l-2 border-[#D4AF37]/40 pl-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-sm">{ch.title}</p>
                      <div className="flex gap-2 text-xs">
                        <button type="button" onClick={() => openCreate('Topic', ch.id)} className="rounded border px-2 py-0.5">+ Topic</button>
                        <button type="button" onClick={() => openEdit('Chapter', ch)} className="rounded border px-2 py-0.5"><Pencil className="w-3 h-3" /></button>
                        <button type="button" onClick={() => setDeleteTarget({ entityType: 'Chapter', id: ch.id, label: ch.title })} className="rounded border border-[#8A273D]/30 text-[#8A273D] px-2 py-0.5"><Trash2 className="w-3 h-3" /></button>
                      </div>
                    </div>

                    {(ch.topics || []).map((tp: any) => (
                      <div key={tp.id} className="ml-3 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-medium text-[#0F1E36]/80">{tp.title}</p>
                          <div className="flex gap-2 text-[11px]">
                            <button type="button" onClick={() => openCreate('Lecture', tp.id)} className="rounded border px-2 py-0.5">+ Lecture</button>
                            <button type="button" onClick={() => openEdit('Topic', tp)} className="rounded border px-1.5 py-0.5"><Pencil className="w-3 h-3" /></button>
                            <button type="button" onClick={() => setDeleteTarget({ entityType: 'Topic', id: tp.id, label: tp.title })} className="rounded border border-[#8A273D]/30 text-[#8A273D] px-1.5 py-0.5"><Trash2 className="w-3 h-3" /></button>
                          </div>
                        </div>

                        {(tp.lectures || []).map((lec: any) => (
                          <div key={lec.id} className="ml-3 rounded-lg bg-[#FAF7F0] p-2.5 text-xs space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-medium">
                                <Video className="w-3.5 h-3.5 text-[#8A273D]" />
                                {lec.title} ({lec.isPublished ? 'Published' : 'Draft'})
                              </span>
                              <div className="flex gap-1.5">
                                <button type="button" onClick={() => openCreate('Material', lec.id)} className="rounded border bg-white px-2 py-0.5">+ Material</button>
                                <button type="button" onClick={() => openEdit('Lecture', lec)} className="rounded border bg-white px-1.5 py-0.5"><Pencil className="w-3 h-3" /></button>
                                <button type="button" onClick={() => setDeleteTarget({ entityType: 'Lecture', id: lec.id, label: lec.title })} className="rounded border border-[#8A273D]/30 bg-white text-[#8A273D] px-1.5 py-0.5"><Trash2 className="w-3 h-3" /></button>
                              </div>
                            </div>
                            {(lec.materials || []).map((mat: any) => (
                              <div key={mat.id} className="ml-4 flex items-center justify-between text-[11px] text-[#0F1E36]/70">
                                <span className="inline-flex items-center gap-1"><FileText className="w-3 h-3" /> {mat.title}</span>
                                <button type="button" onClick={() => setDeleteTarget({ entityType: 'Material', id: mat.id, label: mat.title })} className="text-[#8A273D] hover:underline">Delete</button>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ))}
              </section>
            ))}
          </div>
        )}
      </div>

      {modalOpen ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white border border-[#D4AF37]/40 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{mode === 'create' ? `Create ${entityType}` : `Edit ${entityType}`}</h2>
              <button type="button" onClick={() => setModalOpen(false)}><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <input required placeholder="Title" value={form.title || ''} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded-lg border p-2" />
              {entityType !== 'Material' ? (
                <input type="number" placeholder="Order" value={form.order ?? 0} onChange={(e) => setForm({ ...form, order: e.target.value })} className="w-full rounded-lg border p-2" />
              ) : null}
              {entityType === 'Lecture' && mode === 'create' ? (
                <input placeholder="Video ID" value={form.videoId || ''} onChange={(e) => setForm({ ...form, videoId: e.target.value })} className="w-full rounded-lg border p-2" />
              ) : null}
              {entityType === 'Lecture' ? (
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={Boolean(form.isPublished)} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} />
                  <span>Published</span>
                </label>
              ) : null}
              {entityType === 'Material' && mode === 'create' ? (
                <input required placeholder="File Key / URL" value={form.fileUrl || ''} onChange={(e) => setForm({ ...form, fileUrl: e.target.value })} className="w-full rounded-lg border p-2" />
              ) : null}
              {formError ? <p className="text-[#8A273D] font-medium">{formError}</p> : null}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border px-4 py-2">Cancel</button>
                <button type="submit" disabled={submitting} className="rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2">{submitting ? 'Saving…' : 'Save'}</button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {deleteTarget ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white border border-[#8A273D]/40 p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-[#8A273D] font-bold">
              <AlertTriangle className="w-5 h-5" />
              <h2>Delete {deleteTarget.entityType}?</h2>
            </div>
            <p className="text-xs text-[#0F1E36]/80">Confirm deletion of <strong>{deleteTarget.label}</strong>.</p>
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
