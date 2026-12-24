'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  Video,
  FileText,
  Plus,
  Pencil,
  Trash2,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  X,
} from 'lucide-react';

interface Material {
  id: string;
  title: string;
  fileKey: string;
  fileSizeMb: number;
}

interface Lecture {
  id: string;
  title: string;
  durationSec: number;
  isPublished: boolean;
  videoId: string;
  materials: Material[];
}

interface Topic {
  id: string;
  title: string;
  lectures: Lecture[];
}

interface Chapter {
  id: string;
  title: string;
  topics: Topic[];
}

interface Subject {
  id: string;
  title: string;
  chapters: Chapter[];
}

interface CourseDetail {
  id: string;
  title: string;
  slug: string;
  description: string;
  isPublished: boolean;
  category?: { name: string } | null;
  subjects: Subject[];
}

export default function ManageCourseContentPage() {
  const params = useParams<{ id: string }>();
  const courseId = params?.id || '';
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [newSubjectTitle, setNewSubjectTitle] = useState('');
  const [editing, setEditing] = useState<{
    entityType: 'Subject' | 'Chapter' | 'Topic' | 'Lecture' | 'Material';
    entityId: string;
    title: string;
    videoId?: string;
    fileUrl?: string;
    isPublished?: boolean;
  } | null>(null);

  const loadCourse = useCallback(async () => {
    if (!courseId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/batch/course/${encodeURIComponent(courseId)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Failed to load course content.' });
        setCourse(null);
        return;
      }
      setCourse(data.course || null);
    } catch {
      setFeedback({ type: 'error', text: 'Network error while loading course content.' });
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    loadCourse();
  }, [loadCourse]);

  async function postItem(payload: Record<string, unknown>, okMessage: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/batch/course/${encodeURIComponent(courseId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Failed to create item.' });
        return false;
      }
      setFeedback({ type: 'success', text: okMessage });
      await loadCourse();
      return true;
    } catch {
      setFeedback({ type: 'error', text: 'Network error while creating item.' });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const title = editing.title.trim();
    if (!title) {
      setFeedback({ type: 'error', text: 'Title cannot be empty.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        entityType: editing.entityType,
        entityId: editing.entityId,
        title,
      };
      if (editing.entityType === 'Lecture') {
        if (editing.videoId !== undefined) payload.videoId = editing.videoId.trim() || 'pending';
        if (editing.isPublished !== undefined) payload.isPublished = editing.isPublished;
      }
      if (editing.entityType === 'Material' && editing.fileUrl !== undefined) {
        payload.fileUrl = editing.fileUrl.trim();
      }
      const res = await fetch(`/api/admin/batch/course/${encodeURIComponent(courseId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Failed to update item.' });
        return;
      }
      setFeedback({ type: 'success', text: `${editing.entityType} updated.` });
      setEditing(null);
      await loadCourse();
    } catch {
      setFeedback({ type: 'error', text: 'Network error while updating item.' });
    } finally {
      setBusy(false);
    }
  }

  async function deleteItem(entityType: string, entityId: string, label: string) {
    if (!window.confirm(`Delete ${entityType} "${label}"?`)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/batch/course/${encodeURIComponent(courseId)}?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data.error || 'Failed to delete item.' });
        return;
      }
      setFeedback({ type: 'success', text: `${entityType} deleted.` });
      await loadCourse();
    } catch {
      setFeedback({ type: 'error', text: 'Network error while deleting item.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSubject(e: React.FormEvent) {
    e.preventDefault();
    const title = newSubjectTitle.trim();
    if (!title) {
      setFeedback({ type: 'error', text: 'Please enter a subject title before clicking Add Subject.' });
      return;
    }
    const ok = await postItem({ entityType: 'Subject', title }, `Subject "${title}" added.`);
    if (ok) setNewSubjectTitle('');
  }

  async function handleAddChapter(subjectId: string) {
    const title = window.prompt('Chapter title:')?.trim();
    if (!title) return;
    await postItem({ entityType: 'Chapter', subjectId, title }, 'Chapter added.');
  }

  async function handleAddTopic(chapterId: string) {
    const title = window.prompt('Topic title:')?.trim();
    if (!title) return;
    await postItem({ entityType: 'Topic', chapterId, title }, 'Topic added.');
  }

  async function handleAddLecture(topicId: string) {
    const title = window.prompt('Lecture title:')?.trim();
    if (!title) return;
    const videoId = window.prompt('YouTube Video ID (e.g. dQw4w9WgXcQ):')?.trim() || 'pending';
    await postItem({ entityType: 'Lecture', topicId, title, videoId }, 'Lecture added.');
  }

  async function handleAddMaterial(lectureId: string) {
    const title = window.prompt('Material title:')?.trim();
    if (!title) return;
    const fileUrl = window.prompt('Material file URL / key:')?.trim();
    if (!fileUrl) return;
    await postItem({ entityType: 'Material', lectureId, title, fileUrl }, 'Material added.');
  }

  return (
    <div className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/admin/my-batches"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F1E36]/75 hover:text-[#0F1E36]"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to My Assigned Courses &amp; Batches
          </Link>
          {course?.isPublished && (
            <Link
              href={`/courses/${course.slug}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-neutral-300 text-xs font-semibold text-[#0F1E36] hover:border-[#D4AF37]"
            >
              View Public Course
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        {feedback && (
          <div
            className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-[#8A273D]/10 border-[#8A273D]/30 text-[#8A273D]'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center text-sm text-[#0F1E36]/70">
            Loading assigned course content...
          </div>
        ) : course ? (
          <>
            <div className="bg-white border border-neutral-200 rounded-2xl p-6 shadow-sm space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#FAF7F0] text-[#0F1E36] border border-neutral-200">
                  {course.category?.name || 'General'}
                </span>
                <span
                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                    course.isPublished
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {course.isPublished ? 'Published' : 'Draft / Unpublished'}
                </span>
              </div>
              <h1 className="text-2xl font-bold text-[#0F1E36]">{course.title}</h1>
              <p className="text-xs text-[#0F1E36]/60 font-mono">/{course.slug}</p>
              <p className="text-sm text-[#0F1E36]/75 pt-1">{course.description}</p>
              <p className="text-xs text-[#0F1E36]/60 pt-2">
                Pricing, publishing, deletion, and platform settings remain restricted to Super Admin.
              </p>
            </div>

            {/* Add Subject */}
            <form
              onSubmit={handleAddSubject}
              className="bg-white border border-neutral-200 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                required
                value={newSubjectTitle}
                onChange={(e) => setNewSubjectTitle(e.target.value)}
                placeholder="New subject title..."
                className="flex-1 rounded-xl border border-neutral-300 px-3 py-2 text-sm text-[#0F1E36] bg-white focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 focus:border-[#D4AF37]"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F1E36] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {busy ? 'Adding...' : 'Add Subject'}
              </button>
            </form>

            {/* Hierarchy */}
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-[#0F1E36] flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[#8A273D]" />
                Course Curriculum ({course.subjects.length} Subjects)
              </h2>

              {course.subjects.length === 0 ? (
                <div className="bg-white border border-neutral-200 rounded-2xl p-8 text-center text-sm text-[#0F1E36]/65">
                  No subjects yet. Add your first subject above.
                </div>
              ) : (
                course.subjects.map((subject) => (
                  <div
                    key={subject.id}
                    className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-sm space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-[#0F1E36]">{subject.title}</h3>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAddChapter(subject.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#FAF7F0] border border-neutral-300 text-xs font-semibold text-[#0F1E36] hover:border-[#D4AF37]"
                        >
                          + Chapter
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditing({ entityType: 'Subject', entityId: subject.id, title: subject.title })}
                          className="p-1.5 rounded-lg text-[#0F1E36] hover:bg-neutral-100"
                          title="Edit subject"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => deleteItem('Subject', subject.id, subject.title)}
                          className="p-1.5 rounded-lg text-[#8A273D] hover:bg-[#8A273D]/10"
                          title="Delete subject"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3 pl-3 border-l-2 border-[#D4AF37]/50">
                      {subject.chapters.map((chapter) => (
                        <div key={chapter.id} className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-sm font-semibold text-[#0F1E36]">{chapter.title}</h4>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleAddTopic(chapter.id)}
                                className="px-2 py-0.5 rounded bg-[#FAF7F0] border border-neutral-300 text-[11px] font-semibold text-[#0F1E36]"
                              >
                                + Topic
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setEditing({ entityType: 'Chapter', entityId: chapter.id, title: chapter.title })}
                                className="p-1 text-[#0F1E36] hover:opacity-75"
                                title="Edit chapter"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => deleteItem('Chapter', chapter.id, chapter.title)}
                                className="p-1 text-[#8A273D] hover:opacity-75"
                                title="Delete chapter"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {chapter.topics.map((topic) => (
                            <div key={topic.id} className="pl-3 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-[#8A273D]">{topic.title}</p>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleAddLecture(topic.id)}
                                    className="px-2 py-0.5 rounded bg-white border border-neutral-300 text-[11px] font-semibold text-[#0F1E36]"
                                  >
                                    + Lecture
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setEditing({ entityType: 'Topic', entityId: topic.id, title: topic.title })}
                                    className="p-1 text-[#0F1E36] hover:opacity-75"
                                    title="Edit topic"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => deleteItem('Topic', topic.id, topic.title)}
                                    className="p-1 text-[#8A273D] hover:opacity-75"
                                    title="Delete topic"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </div>
                              </div>

                              {topic.lectures.map((lecture) => (
                                <div
                                  key={lecture.id}
                                  className="bg-[#FAF7F0] border border-neutral-200 rounded-lg px-3 py-2 text-xs space-y-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="flex items-center gap-2 font-medium text-[#0F1E36]">
                                      <Video className="w-3.5 h-3.5 text-[#8A273D]" />
                                      {lecture.title}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => handleAddMaterial(lecture.id)}
                                        className="px-2 py-0.5 rounded bg-white border border-neutral-300 text-[10px] font-semibold text-[#0F1E36]"
                                      >
                                        + Material
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          setEditing({
                                            entityType: 'Lecture',
                                            entityId: lecture.id,
                                            title: lecture.title,
                                            videoId: lecture.videoId,
                                            isPublished: lecture.isPublished,
                                          })
                                        }
                                        className="p-1 text-[#0F1E36] hover:opacity-75"
                                        title="Edit lecture"
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => deleteItem('Lecture', lecture.id, lecture.title)}
                                        className="p-1 text-[#8A273D] hover:opacity-75"
                                        title="Delete lecture"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                  {lecture.materials.map((m) => (
                                    <div
                                      key={m.id}
                                      className="pl-5 flex items-center justify-between text-[11px] text-[#0F1E36]/75"
                                    >
                                      <span className="inline-flex items-center gap-1">
                                        <FileText className="w-3 h-3" />
                                        {m.title}
                                      </span>
                                      <span className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() =>
                                            setEditing({
                                              entityType: 'Material',
                                              entityId: m.id,
                                              title: m.title,
                                              fileUrl: m.fileKey,
                                            })
                                          }
                                          className="text-[#0F1E36] hover:opacity-75"
                                          title="Edit material"
                                        >
                                          <Pencil className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={busy}
                                          onClick={() => deleteItem('Material', m.id, m.title)}
                                          className="text-[#8A273D] hover:opacity-75"
                                          title="Delete material"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        ) : null}
      </div>

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white border border-neutral-200 rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0F1E36]">Edit {editing.entityType}</h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="text-neutral-500 hover:text-[#0F1E36]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#0F1E36] mb-1">Title *</label>
                <input
                  required
                  value={editing.title}
                  onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                  className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 focus:border-[#D4AF37]"
                />
              </div>
              {editing.entityType === 'Lecture' && (
                <>
                  <div>
                    <label className="block font-semibold text-[#0F1E36] mb-1">YouTube Video ID</label>
                    <input
                      value={editing.videoId || ''}
                      onChange={(e) => setEditing({ ...editing, videoId: e.target.value })}
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-[#0F1E36] font-mono"
                    />
                  </div>
                  <label className="flex items-center gap-2 font-semibold text-[#0F1E36]">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.isPublished)}
                      onChange={(e) => setEditing({ ...editing, isPublished: e.target.checked })}
                      className="w-4 h-4 accent-[#D4AF37]"
                    />
                    <span>Published</span>
                  </label>
                </>
              )}
              {editing.entityType === 'Material' && (
                <div>
                  <label className="block font-semibold text-[#0F1E36] mb-1">File URL / Key</label>
                  <input
                    value={editing.fileUrl || ''}
                    onChange={(e) => setEditing({ ...editing, fileUrl: e.target.value })}
                    className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-[#0F1E36] font-mono"
                  />
                </div>
              )}
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl border border-neutral-300 bg-white text-xs font-semibold text-[#0F1E36] hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-xs font-bold text-[#0F1E36] disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
