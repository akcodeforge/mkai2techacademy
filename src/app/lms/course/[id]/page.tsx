'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  GraduationCap,
  PlayCircle,
  CheckCircle,
  FileText,
  Clock,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  Shield,
  Layers,
} from 'lucide-react';

export default function LmsCoursePage() {
  const params = useParams();
  const courseId = params.id as string;
  const router = useRouter();

  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const formatDuration = (durationSec?: number | null) => {
    const secs = Number(durationSec) || 0;
    if (secs <= 0) return 'Duration not set';
    const totalMins = Math.floor(secs / 60);
    if (totalMins < 60) {
      const m = Math.max(1, totalMins);
      return `${m} ${m === 1 ? 'min' : 'mins'}`;
    }
    const hrs = Math.floor(totalMins / 60);
    const remMins = totalMins % 60;
    const hrLabel = `${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`;
    return remMins > 0 ? `${hrLabel} ${remMins} ${remMins === 1 ? 'min' : 'mins'}` : hrLabel;
  };

  const handleToggleComplete = async (lectureId: string, nextCompleted: boolean) => {
    if (togglingId) return;
    setTogglingId(lectureId);
    try {
      const res = await fetch('/api/lms/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lectureId, isCompleted: nextCompleted }),
      });
      if (!res.ok) return;
      const json = await res.json();
      setData((prev: any) => {
        if (!prev?.course) return prev;
        let total = 0;
        let completedCount = 0;
        const nextSubjects = (prev.course.subjects || []).map((sub: any) => ({
          ...sub,
          chapters: (sub.chapters || []).map((ch: any) => ({
            ...ch,
            topics: (ch.topics || []).map((tp: any) => ({
              ...tp,
              lectures: (tp.lectures || []).map((lec: any) => {
                total += 1;
                const isTarget = lec.id === lectureId;
                const updatedRec = isTarget ? json.progress : lec.progressRecords?.[0];
                const isDone = Boolean(updatedRec?.isCompleted);
                if (isDone) completedCount += 1;
                return isTarget ? { ...lec, progressRecords: updatedRec ? [updatedRec] : [] } : lec;
              }),
            })),
          })),
        }));
        const pct = total > 0 ? Math.round((completedCount / total) * 100) : 0;
        return {
          ...prev,
          course: { ...prev.course, subjects: nextSubjects },
          progress: {
            ...prev.progress,
            totalLectures: total,
            completedLectures: completedCount,
            progressPercentage: pct,
          },
        };
      });
    } finally {
      setTogglingId(null);
    }
  };

  useEffect(() => {
    async function fetchCourse() {
      try {
        const res = await fetch(`/api/lms/course/${courseId}`);
        const json = await res.json();
        if (res.ok) {
          setData(json);
          // Auto-expand all subjects by default
          const exp: Record<string, boolean> = {};
          json.course?.subjects?.forEach((s: any) => {
            exp[s.id] = true;
          });
          setExpandedSubjects(exp);
        } else {
          setError(json.error || 'Failed to load course curriculum.');
        }
      } catch (err: any) {
        setError(err.message || 'Network error.');
      } finally {
        setLoading(false);
      }
    }
    fetchCourse();
  }, [courseId]);

  const toggleSubject = (subId: string) => {
    setExpandedSubjects((prev) => ({ ...prev, [subId]: !prev[subId] }));
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Loading course syllabus...</span>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6 text-slate-200">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-4">
          <Shield className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-white">Access Restricted</h2>
          <p className="text-xs text-slate-400 leading-relaxed">{error}</p>
          <div className="pt-2 flex justify-center gap-3">
            <Link
              href="/courses"
              className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
            >
              Browse Course Catalog
            </Link>
            <Link
              href="/student/dashboard"
              className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 font-semibold text-xs"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { course, progress } = data;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Header */}
      <header className="h-16 bg-slate-900 border-b border-slate-800 px-6 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <Link
            href="/student/dashboard"
            className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-base font-bold text-white leading-tight">{course.title}</h1>
            <span className="text-xs text-amber-400 font-medium">{course.category.name}</span>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div className="hidden sm:block text-right">
            <span className="text-slate-400 block text-[10px] uppercase font-bold">Progress</span>
            <span className="text-amber-400 font-extrabold text-sm">{progress.progressPercentage}%</span>
          </div>
          <div className="w-24 bg-slate-800 rounded-full h-2 hidden sm:block overflow-hidden">
            <div
              className="bg-amber-400 h-2 rounded-full"
              style={{ width: `${progress.progressPercentage}%` }}
            />
          </div>
        </div>
      </header>

      {/* Main Body */}
      <main className="max-w-5xl w-full mx-auto p-6 md:p-8 space-y-8 flex-1">
        {/* Course Intro Banner */}
        <div className="p-6 md:p-8 rounded-2xl bg-gradient-to-r from-amber-500/10 via-slate-900 to-slate-900 border border-amber-500/20 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold uppercase tracking-wider">
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Active Curriculum</span>
          </div>
          <h2 className="text-2xl font-bold text-white">{course.title}</h2>
          <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">{course.description}</p>
        </div>

        {/* Subjects & Hierarchy */}
        <div className="space-y-6">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Layers className="w-5 h-5 text-amber-400" />
            <span>Course Curriculum ({course.subjects?.length || 0} Modules)</span>
          </h3>

          <div className="space-y-4">
            {course.subjects?.map((subject: any) => {
              const isExpanded = expandedSubjects[subject.id];
              return (
                <div
                  key={subject.id}
                  className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden shadow-lg"
                >
                  <button
                    onClick={() => toggleSubject(subject.id)}
                    className="w-full p-5 flex items-center justify-between text-left hover:bg-slate-850 transition-colors"
                  >
                    <div className="space-y-0.5">
                      <span className="text-[10px] uppercase font-bold text-amber-400 tracking-wider">
                        Module {subject.order}
                      </span>
                      <h4 className="text-base font-bold text-white">{subject.title}</h4>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="w-5 h-5 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-5 h-5 text-slate-400" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="p-5 pt-0 border-t border-slate-800/80 space-y-6 bg-slate-950/40">
                      {subject.chapters?.map((chapter: any) => (
                        <div key={chapter.id} className="space-y-3">
                          <h5 className="text-xs font-bold text-slate-300 uppercase tracking-wide border-b border-slate-800/60 pb-1.5">
                            Chapter {chapter.order}: {chapter.title}
                          </h5>

                          <div className="space-y-3">
                            {chapter.topics?.map((topic: any) => (
                              <div key={topic.id} className="space-y-2 pl-2">
                                <span className="text-xs font-semibold text-slate-400 block">
                                  Topic: {topic.title}
                                </span>

                                <div className="space-y-2">
                                  {topic.lectures?.map((lecture: any) => {
                                    const progressRec = lecture.progressRecords?.[0];
                                    const completed = progressRec?.isCompleted;
                                    const watchedMins = progressRec?.lastPositionSec
                                      ? Math.floor(progressRec.lastPositionSec / 60)
                                      : 0;

                                    return (
                                      <div
                                        key={lecture.id}
                                        className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-700 transition-all"
                                      >
                                        <div className="flex items-center gap-3 overflow-hidden">
                                          <div
                                            className={`p-2 rounded-lg shrink-0 ${
                                              completed
                                                ? 'bg-emerald-500/15 text-emerald-400'
                                                : progressRec
                                                ? 'bg-amber-500/15 text-amber-400'
                                                : 'bg-slate-800 text-slate-400'
                                            }`}
                                          >
                                            {completed ? (
                                              <CheckCircle className="w-4 h-4" />
                                            ) : (
                                              <PlayCircle className="w-4 h-4" />
                                            )}
                                          </div>

                                          <div className="overflow-hidden">
                                            <span className="font-semibold text-xs text-white block truncate">
                                              {lecture.title}
                                            </span>
                                            <span className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                                              <Clock className="w-3 h-3" />
                                              {formatDuration(lecture.durationSec)}
                                              {lecture.materials?.length > 0 && (
                                                <span className="text-amber-400 flex items-center gap-1">
                                                  • <FileText className="w-3 h-3" />
                                                  {lecture.materials.length} PDF Notes
                                                </span>
                                              )}
                                              {progressRec && !completed && (
                                                <span className="text-amber-300">
                                                  • Resumes at {watchedMins}m
                                                </span>
                                              )}
                                            </span>
                                          </div>
                                        </div>

                                        <div className="flex items-center gap-3 shrink-0">
                                          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 cursor-pointer select-none">
                                            <input
                                              type="checkbox"
                                              checked={Boolean(completed)}
                                              disabled={togglingId === lecture.id}
                                              onChange={(e) => handleToggleComplete(lecture.id, e.target.checked)}
                                              className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
                                            />
                                            <span>{completed ? 'Completed' : 'Mark as Complete'}</span>
                                          </label>
                                          <Link
                                            href={`/lms/lecture/${lecture.id}`}
                                            className="shrink-0 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                                          >
                                            <PlayCircle className="w-4 h-4 fill-slate-950 text-amber-500" />
                                            <span>
                                              {completed
                                                ? 'Replay'
                                                : progressRec
                                                ? 'Resume'
                                                : 'Start Lesson'}
                                            </span>
                                          </Link>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}
