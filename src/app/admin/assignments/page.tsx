'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  UserPlus,
  Trash2,
  Layers,
  BookOpen,
  Search,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

interface AdminOption {
  userId: string;
  adminProfileId: string;
  name: string;
  email: string;
}

interface AssignmentRecord {
  id: string;
  adminProfileId: string;
  adminProfile: {
    id: string;
    user: { id: string; name: string; email: string; isActive: boolean };
  };
}

interface CourseItem {
  id: string;
  title: string;
  slug: string;
  isPublished: boolean;
  deletedAt: string | null;
  teacherAssignments: AssignmentRecord[];
}

interface BatchItem {
  id: string;
  name: string;
  slug: string;
  isPublished: boolean;
  deletedAt: string | null;
  adminAssignments: AssignmentRecord[];
}

function StatusBadge({ isPublished, deletedAt }: { isPublished: boolean; deletedAt: string | null }) {
  if (deletedAt) {
    return (
      <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#8A273D]/10 text-[#8A273D] border border-[#8A273D]/25">
        Inactive / Archived
      </span>
    );
  }
  if (isPublished) {
    return (
      <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        Published
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
      Draft
    </span>
  );
}

export default function AssignmentsPage() {
  const [view, setView] = useState<'ALL' | 'COURSES' | 'BATCHES'>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [admins, setAdmins] = useState<AdminOption[]>([]);
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [selectedByKey, setSelectedByKey] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  async function loadAssignments() {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/super/assignments', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'Failed to load assignments.' });
        return;
      }
      setAdmins(data.admins || []);
      setCourses(data.courses || []);
      setBatches(data.batches || []);
    } catch {
      setMessage({ type: 'error', text: 'Network error while loading assignments.' });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAssignments();
  }, []);

  async function handleToggleCoursePublish(course: CourseItem) {
    if (course.deletedAt) {
      setMessage({
        type: 'error',
        text: 'Deleted / Archived courses cannot be published directly. Restore the course from Recycle Bin first.',
      });
      return;
    }
    const nextPublished = !course.isPublished;
    const actionLabel = nextPublished ? 'Publish' : 'Unpublish';
    if (!window.confirm(`${actionLabel} "${course.title}"?`)) return;

    setBusyKey(`status:${course.id}`);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/super/courses/${encodeURIComponent(course.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublished: nextPublished }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || `Failed to ${actionLabel.toLowerCase()} course.` });
        return;
      }
      setMessage({
        type: 'success',
        text: `Course "${course.title}" ${nextPublished ? 'published' : 'unpublished'} successfully.`,
      });
      await loadAssignments();
    } catch {
      setMessage({ type: 'error', text: 'Network error while updating course status.' });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAssign(type: 'COURSE' | 'BATCH', targetId: string) {
    const stateKey = `${type}:${targetId}`;
    const adminProfileId = selectedByKey[stateKey] || '';
    if (!adminProfileId) {
      setMessage({ type: 'error', text: 'Please select a Batch Admin / Teacher first.' });
      return;
    }
    setBusyKey(`assign:${stateKey}`);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/super/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, adminProfileId, targetId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'Failed to save assignment.' });
        return;
      }
      setMessage({ type: 'success', text: 'Assignment saved successfully.' });
      setSelectedByKey((prev) => ({ ...prev, [stateKey]: '' }));
      await loadAssignments();
    } catch {
      setMessage({ type: 'error', text: 'Network error while saving assignment.' });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemove(type: 'COURSE' | 'BATCH', assignmentId: string) {
    setBusyKey(`remove:${assignmentId}`);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/admin/super/assignments?type=${type}&id=${encodeURIComponent(assignmentId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        setMessage({ type: 'error', text: data.error || 'Failed to remove assignment.' });
        return;
      }
      setMessage({ type: 'success', text: 'Assignment removed.' });
      await loadAssignments();
    } catch {
      setMessage({ type: 'error', text: 'Network error while removing assignment.' });
    } finally {
      setBusyKey(null);
    }
  }

  const q = search.trim().toLowerCase();
  const filteredCourses = useMemo(
    () =>
      courses.filter(
        (c) =>
          !q ||
          c.title.toLowerCase().includes(q) ||
          c.slug.toLowerCase().includes(q) ||
          c.teacherAssignments.some(
            (a) =>
              a.adminProfile.user.name.toLowerCase().includes(q) ||
              a.adminProfile.user.email.toLowerCase().includes(q)
          )
      ),
    [courses, q]
  );

  const filteredBatches = useMemo(
    () =>
      batches.filter(
        (b) =>
          !q ||
          b.name.toLowerCase().includes(q) ||
          b.slug.toLowerCase().includes(q) ||
          b.adminAssignments.some(
            (a) =>
              a.adminProfile.user.name.toLowerCase().includes(q) ||
              a.adminProfile.user.email.toLowerCase().includes(q)
          )
      ),
    [batches, q]
  );

  return (
    <div className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#0F1E36]">
              Batch Admin / Teacher Assignments
            </h1>
            <p className="text-sm text-[#0F1E36]/70 mt-1">
              Single unified view using existing active BATCH_ADMIN accounts across all courses (
              {courses.length}) and all batches ({batches.length}).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['ALL', 'COURSES', 'BATCHES'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setView(mode)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
                  view === mode
                    ? 'bg-[#D4AF37] text-[#0F1E36] border-[#D4AF37] shadow-sm'
                    : 'bg-white text-[#0F1E36] border-neutral-300 hover:border-[#D4AF37]'
                }`}
              >
                {mode === 'ALL'
                  ? `All (${courses.length + batches.length})`
                  : mode === 'COURSES'
                  ? `Courses (${courses.length})`
                  : `Batches (${batches.length})`}
              </button>
            ))}
          </div>
        </div>

        {/* Search Bar */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-4 shadow-sm">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search courses, batches, or teacher name/email..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-neutral-300 bg-white text-[#0F1E36] placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 focus:border-[#D4AF37]"
            />
          </div>
        </div>

        {/* Feedback Banner */}
        {message && (
          <div
            className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm border ${
              message.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-[#8A273D]/10 border-[#8A273D]/30 text-[#8A273D]'
            }`}
          >
            {message.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center text-sm text-[#0F1E36]/70">
            Loading courses, batches, and active BATCH_ADMIN accounts...
          </div>
        ) : (
          <div className="space-y-8">
            {/* Courses */}
            {(view === 'ALL' || view === 'COURSES') && (
              <section className="space-y-4">
                <h2 className="text-lg font-bold text-[#0F1E36] flex items-center gap-2">
                  <BookOpen className="w-5 h-5 text-[#8A273D]" />
                  Courses ({filteredCourses.length} of {courses.length})
                </h2>
                {filteredCourses.length === 0 && (
                  <div className="bg-white border border-neutral-200 rounded-2xl p-8 text-center text-sm text-[#0F1E36]/70">
                    No courses match your search.
                  </div>
                )}
                {filteredCourses.map((course) => {
                  const stateKey = `COURSE:${course.id}`;
                  return (
                    <div
                      key={course.id}
                      className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-sm space-y-4"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-[#0F1E36]">{course.title}</h3>
                            <StatusBadge
                              isPublished={course.isPublished}
                              deletedAt={course.deletedAt}
                            />
                            {!course.deletedAt && (
                              <button
                                type="button"
                                disabled={busyKey === `status:${course.id}`}
                                onClick={() => handleToggleCoursePublish(course)}
                                className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border border-neutral-300 bg-white hover:border-[#D4AF37] text-[#0F1E36] disabled:opacity-50 transition"
                              >
                                {course.isPublished ? 'Unpublish' : 'Publish'}
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-[#0F1E36]/60 font-mono">{course.slug}</p>
                        </div>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <select
                            value={selectedByKey[stateKey] || ''}
                            onChange={(e) =>
                              setSelectedByKey((prev) => ({
                                ...prev,
                                [stateKey]: e.target.value,
                              }))
                            }
                            className="bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 focus:border-[#D4AF37]"
                          >
                            <option value="">Select Teacher...</option>
                            {admins.map((a) => (
                              <option key={a.adminProfileId} value={a.adminProfileId}>
                                {a.name} ({a.email})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyKey === `assign:${stateKey}`}
                            onClick={() => handleAssign('COURSE', course.id)}
                            className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F1E36] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Assign
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {course.teacherAssignments.length === 0 ? (
                          <span className="text-xs text-neutral-500">No teachers assigned.</span>
                        ) : (
                          course.teacherAssignments.map((a) => (
                            <div
                              key={a.id}
                              className="inline-flex items-center gap-2 bg-[#FAF7F0] border border-neutral-200 rounded-lg px-3 py-1.5 text-xs text-[#0F1E36]"
                            >
                              <span className="font-medium">{a.adminProfile.user.name}</span>
                              <span className="text-[#0F1E36]/60">
                                ({a.adminProfile.user.email})
                              </span>
                              <button
                                type="button"
                                disabled={busyKey === `remove:${a.id}`}
                                onClick={() => handleRemove('COURSE', a.id)}
                                className="text-[#8A273D] hover:opacity-75 disabled:opacity-40"
                                title="Remove assignment"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </section>
            )}

            {/* Batches */}
            {(view === 'ALL' || view === 'BATCHES') && (
              <section className="space-y-4">
                <h2 className="text-lg font-bold text-[#0F1E36] flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[#8A273D]" />
                  Batches ({filteredBatches.length} of {batches.length})
                </h2>
                {filteredBatches.length === 0 && (
                  <div className="bg-white border border-neutral-200 rounded-2xl p-8 text-center text-sm text-[#0F1E36]/70">
                    No batches match your search.
                  </div>
                )}
                {filteredBatches.map((batch) => {
                  const stateKey = `BATCH:${batch.id}`;
                  return (
                    <div
                      key={batch.id}
                      className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-sm space-y-4"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-[#0F1E36]">{batch.name}</h3>
                            <StatusBadge
                              isPublished={batch.isPublished}
                              deletedAt={batch.deletedAt}
                            />
                          </div>
                          <p className="text-xs text-[#0F1E36]/60 font-mono">{batch.slug}</p>
                        </div>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <select
                            value={selectedByKey[stateKey] || ''}
                            onChange={(e) =>
                              setSelectedByKey((prev) => ({
                                ...prev,
                                [stateKey]: e.target.value,
                              }))
                            }
                            className="bg-white border border-neutral-300 rounded-xl px-3 py-2 text-xs text-[#0F1E36] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/50 focus:border-[#D4AF37]"
                          >
                            <option value="">Select Teacher...</option>
                            {admins.map((a) => (
                              <option key={a.adminProfileId} value={a.adminProfileId}>
                                {a.name} ({a.email})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyKey === `assign:${stateKey}`}
                            onClick={() => handleAssign('BATCH', batch.id)}
                            className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F1E36] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 transition"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Assign
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {batch.adminAssignments.length === 0 ? (
                          <span className="text-xs text-neutral-500">No teachers assigned.</span>
                        ) : (
                          batch.adminAssignments.map((a) => (
                            <div
                              key={a.id}
                              className="inline-flex items-center gap-2 bg-[#FAF7F0] border border-neutral-200 rounded-lg px-3 py-1.5 text-xs text-[#0F1E36]"
                            >
                              <span className="font-medium">{a.adminProfile.user.name}</span>
                              <span className="text-[#0F1E36]/60">
                                ({a.adminProfile.user.email})
                              </span>
                              <button
                                type="button"
                                disabled={busyKey === `remove:${a.id}`}
                                onClick={() => handleRemove('BATCH', a.id)}
                                className="text-[#8A273D] hover:opacity-75 disabled:opacity-40"
                                title="Remove assignment"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
