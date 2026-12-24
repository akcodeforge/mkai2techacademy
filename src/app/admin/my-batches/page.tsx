'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Layers, BookOpen, Users, RefreshCw, AlertCircle, ArrowRight } from 'lucide-react';

interface AssignedBatch {
  id: string;
  name: string;
  slug: string;
  isPublished: boolean;
  validityType: string;
  assignedAt: string;
  category?: { name: string } | null;
  _count?: {
    subjects: number;
    entitlements: number;
  };
}

interface AssignedCourse {
  id: string;
  title: string;
  slug: string;
  isPublished: boolean;
  validityType: string;
  assignedAt: string;
  category?: { name: string } | null;
  _count?: {
    subjects: number;
    entitlements: number;
  };
}

export default function MyAssignedBatchesPage() {
  const [batches, setBatches] = useState<AssignedBatch[]>([]);
  const [courses, setCourses] = useState<AssignedCourse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAssigned = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/batch/assigned', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to load assigned courses and batches.');
        return;
      }
      setBatches(Array.isArray(data.batches) ? data.batches : []);
      setCourses(Array.isArray(data.courses) ? data.courses : []);
    } catch {
      setError('Network error while loading assigned courses and batches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAssigned();
  }, [fetchAssigned]);

  return (
    <div className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#0F1E36] flex items-center gap-2.5">
              <Layers className="w-6 h-6 text-[#D4AF37]" />
              My Assigned Courses &amp; Batches
            </h1>
            <p className="text-sm text-[#0F1E36]/70 mt-1">
              View your assigned courses and manage curriculum for your assigned batches.
            </p>
          </div>

          <button
            onClick={fetchAssigned}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white hover:bg-neutral-50 text-[#0F1E36] text-sm font-semibold border border-neutral-300 shadow-sm transition-colors disabled:opacity-50 self-start sm:self-auto"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-44 rounded-2xl bg-white border border-neutral-200 animate-pulse p-5"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-[#8A273D]/10 border border-[#8A273D]/30 p-6 flex items-start gap-3 text-[#8A273D]">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <h2 className="font-semibold">Unable to load assignments</h2>
              <p className="text-sm mt-1">{error}</p>
            </div>
          </div>
        ) : (
          <>
            {/* My Assigned Courses */}
            <section className="space-y-4">
              <h2 className="text-lg font-bold text-[#0F1E36] flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[#8A273D]" />
                My Assigned Courses ({courses.length})
              </h2>

              {courses.length === 0 ? (
                <div className="rounded-2xl bg-white border border-neutral-200 p-8 text-center shadow-sm">
                  <BookOpen className="w-9 h-9 text-neutral-400 mx-auto mb-2" />
                  <h3 className="text-base font-semibold text-[#0F1E36]">No Courses Assigned</h3>
                  <p className="text-sm text-[#0F1E36]/65 mt-1 max-w-md mx-auto">
                    You do not have any courses assigned yet. Contact a Super Admin to assign courses to your account.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {courses.map((course) => (
                    <div
                      key={course.id}
                      className="rounded-2xl bg-white border border-neutral-200 p-5 shadow-sm flex flex-col justify-between gap-4 hover:border-[#D4AF37] transition-colors"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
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
                            {course.isPublished ? 'Published' : 'Draft'}
                          </span>
                        </div>

                        <h3 className="text-lg font-bold text-[#0F1E36] mt-3 line-clamp-2">
                          {course.title}
                        </h3>
                        <p className="text-xs text-[#0F1E36]/60 font-mono mt-1 truncate">
                          /{course.slug}
                        </p>

                        <div className="flex items-center gap-4 mt-4 text-xs text-[#0F1E36]/75">
                          <span className="flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 text-[#8A273D]" />
                            {course._count?.subjects ?? 0} Subjects
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[#0F1E36]/60" />
                            {course._count?.entitlements ?? 0} Students
                          </span>
                        </div>
                      </div>

                      <Link
                        href={`/admin/courses/${course.id}/content`}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F1E36] font-bold text-sm transition-colors"
                      >
                        Manage Course
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* My Assigned Batches */}
            <section className="space-y-4">
              <h2 className="text-lg font-bold text-[#0F1E36] flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#D4AF37]" />
                My Assigned Batches ({batches.length})
              </h2>

              {batches.length === 0 ? (
                <div className="rounded-2xl bg-white border border-neutral-200 p-8 text-center shadow-sm">
                  <Layers className="w-9 h-9 text-neutral-400 mx-auto mb-2" />
                  <h3 className="text-base font-semibold text-[#0F1E36]">No Batches Assigned</h3>
                  <p className="text-sm text-[#0F1E36]/65 mt-1 max-w-md mx-auto">
                    You do not have any batches assigned yet. Contact a Super Admin to assign batches to your account.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {batches.map((batch) => (
                    <div
                      key={batch.id}
                      className="rounded-2xl bg-white border border-neutral-200 p-5 shadow-sm flex flex-col justify-between gap-4 hover:border-[#D4AF37] transition-colors"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-[#FAF7F0] text-[#0F1E36] border border-neutral-200">
                            {batch.category?.name || 'General'}
                          </span>
                          <span
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                              batch.isPublished
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {batch.isPublished ? 'Published' : 'Draft'}
                          </span>
                        </div>

                        <h3 className="text-lg font-bold text-[#0F1E36] mt-3 line-clamp-2">
                          {batch.name}
                        </h3>
                        <p className="text-xs text-[#0F1E36]/60 font-mono mt-1 truncate">
                          /{batch.slug}
                        </p>

                        <div className="flex items-center gap-4 mt-4 text-xs text-[#0F1E36]/75">
                          <span className="flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5 text-[#8A273D]" />
                            {batch._count?.subjects ?? 0} Subjects
                          </span>
                          <span className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-[#0F1E36]/60" />
                            {batch._count?.entitlements ?? 0} Students
                          </span>
                        </div>
                      </div>

                      <Link
                        href={`/admin/batches/${batch.id}/content`}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02e] text-[#0F1E36] font-bold text-sm transition-colors"
                      >
                        Manage Curriculum
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
