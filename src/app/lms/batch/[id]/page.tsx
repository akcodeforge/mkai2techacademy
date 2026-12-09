'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Sparkles,
  PlayCircle,
  CheckCircle,
  FileText,
  Clock,
  ChevronDown,
  ChevronUp,
  ArrowLeft,
  Shield,
  Layers,
  Megaphone,
} from 'lucide-react';

export default function LmsBatchPage() {
  const params = useParams();
  const batchId = params.id as string;

  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});

  useEffect(() => {
    async function fetchBatch() {
      try {
        const res = await fetch(`/api/lms/batch/${batchId}`);
        const json = await res.json();
        if (res.ok) {
          setData(json);
          const exp: Record<string, boolean> = {};
          json.batch?.subjects?.forEach((s: any) => {
            exp[s.id] = true;
          });
          setExpandedSubjects(exp);
        } else {
          setError(json.error || 'Failed to load batch classroom.');
        }
      } catch (err: any) {
        setError(err.message || 'Network error.');
      } finally {
        setLoading(false);
      }
    }
    fetchBatch();
  }, [batchId]);

  const toggleSubject = (subId: string) => {
    setExpandedSubjects((prev) => ({ ...prev, [subId]: !prev[subId] }));
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Connecting to Classroom Batch...</span>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6 text-slate-200">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-4">
          <Shield className="w-12 h-12 text-rose-500 mx-auto" />
          <h2 className="text-lg font-bold text-white">Enrollment Required</h2>
          <p className="text-xs text-slate-400 leading-relaxed">{error}</p>
          <div className="pt-2 flex justify-center gap-3">
            <Link
              href="/batches"
              className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-bold text-xs"
            >
              Browse Batches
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

  const { batch, progress } = data;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="h-16 bg-slate-900 border-b border-slate-800 px-6 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <Link
            href="/student/dashboard"
            className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-base font-bold text-white leading-tight">{batch.name}</h1>
            <span className="text-xs text-emerald-400 font-medium">
              Target: {batch.targetExam || 'Competitive Exam'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div className="hidden sm:block text-right">
            <span className="text-slate-400 block text-[10px] uppercase font-bold">Progress</span>
            <span className="text-emerald-400 font-extrabold text-sm">{progress.progressPercentage}%</span>
          </div>
          <div className="w-24 bg-slate-800 rounded-full h-2 hidden sm:block overflow-hidden">
            <div
              className="bg-emerald-400 h-2 rounded-full"
              style={{ width: `${progress.progressPercentage}%` }}
            />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl w-full mx-auto p-6 md:p-8 space-y-8 flex-1">
        {/* Batch Intro Banner */}
        <div className="p-6 md:p-8 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-slate-900 to-slate-900 border border-emerald-500/20 space-y-3">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Classroom Batch</span>
          </div>
          <h2 className="text-2xl font-bold text-white">{batch.name}</h2>
          <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">{batch.description}</p>
        </div>

        {/* Batch Announcements (if any) */}
        {batch.announcements?.length > 0 && (
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-emerald-400" />
              <span>Batch Notices & Announcements</span>
            </h3>
            <div className="space-y-2">
              {batch.announcements.map((ann: any) => (
                <div
                  key={ann.id}
                  className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-1 text-xs"
                >
                  <div className="flex justify-between font-bold text-emerald-300">
                    <span>{ann.title}</span>
                    <span className="text-[10px] text-slate-500">
                      {new Date(ann.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">{ann.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Subjects & Hierarchy */}
        <div className="space-y-6">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Layers className="w-5 h-5 text-emerald-400" />
            <span>Academic Curriculum ({batch.subjects?.length || 0} Subjects)</span>
          </h3>

          <div className="space-y-4">
            {batch.subjects?.map((subject: any) => {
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
                      <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">
                        Subject {subject.order}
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
                                              {Math.floor(lecture.durationSec / 60)} mins
                                              {lecture.materials?.length > 0 && (
                                                <span className="text-emerald-400 flex items-center gap-1">
                                                  • <FileText className="w-3 h-3" />
                                                  {lecture.materials.length} PDF Practice Sheets
                                                </span>
                                              )}
                                            </span>
                                          </div>
                                        </div>

                                        <Link
                                          href={`/lms/lecture/${lecture.id}`}
                                          className="shrink-0 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                                        >
                                          <PlayCircle className="w-4 h-4 fill-slate-950 text-emerald-500" />
                                          <span>
                                            {completed
                                              ? 'Replay'
                                              : progressRec
                                              ? 'Resume'
                                              : 'Start Lesson'}
                                          </span>
                                        </Link>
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
