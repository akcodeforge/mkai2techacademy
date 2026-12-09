'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  PlayCircle,
  GraduationCap,
  Clock,
  Calendar,
  FileText,
  Megaphone,
  CheckCircle,
  ArrowRight,
  TrendingUp,
  Sparkles,
  AlertCircle,
} from 'lucide-react';

export default function StudentDashboardPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDashboard() {
      try {
        const res = await fetch('/api/student/dashboard');
        if (res.ok) {
          const json = await res.json();
          setData(json.data);
        }
      } catch (err) {
        console.error('Error loading dashboard:', err);
      } finally {
        setLoading(false);
      }
    }
    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Retrieving your learning progress...</span>
        </div>
      </div>
    );
  }

  const {
    user,
    continueLearning,
    enrolledCourses = [],
    enrolledBatches = [],
    dailyNewLectures = [],
    studyMaterials = [],
    announcements = [],
    activeTicketsCount = 0,
  } = data || {};

  return (
    <div className="space-y-8">
      {/* 1. Header & Greeting */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2">
            Welcome back, {user?.name || 'Student'}! <span className="text-amber-400">🎓</span>
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Keep the momentum going. Track your course progress, attend batches, and resolve academic doubts.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/student/courses"
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-colors"
          >
            My Enrolled Curriculum
          </Link>
          <Link
            href="/student/tickets"
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors shadow-sm"
          >
            Ask a Doubt ({activeTicketsCount})
          </Link>
        </div>
      </div>

      {/* 2. Resume Learning Hero Card */}
      {continueLearning ? (
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-amber-500/15 via-slate-900 to-slate-900 border border-amber-500/30 p-6 md:p-8 shadow-xl">
          <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold uppercase tracking-wider border border-amber-500/30">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Resume Learning</span>
              </div>
              <h2 className="text-xl md:text-2xl font-bold text-white leading-tight">
                {continueLearning.lectureTitle}
              </h2>
              <p className="text-sm text-slate-300 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-amber-400" />
                <span>{continueLearning.courseOrBatchTitle}</span>
              </p>

              {/* Progress bar */}
              <div className="space-y-1.5 pt-2">
                <div className="flex justify-between text-xs text-slate-400 font-medium">
                  <span>Progress: {continueLearning.progressPercentage}%</span>
                  <span>
                    {Math.floor(continueLearning.lastPositionSec / 60)}m /{' '}
                    {Math.floor(continueLearning.durationSec / 60)}m
                  </span>
                </div>
                <div className="w-full bg-slate-800 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-amber-500 to-amber-400 h-2.5 rounded-full transition-all duration-500"
                    style={{ width: `${continueLearning.progressPercentage}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="shrink-0">
              <Link
                href={`/lms/lecture/${continueLearning.lectureId}`}
                className="inline-flex items-center gap-3 px-6 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-all transform hover:-translate-y-0.5 shadow-lg shadow-amber-500/20"
              >
                <PlayCircle className="w-5 h-5 fill-slate-950 text-amber-500" />
                <span>Resume from {Math.floor(continueLearning.lastPositionSec / 60)}m</span>
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-white">Start your first lesson</h3>
            <p className="text-xs text-slate-400 mt-1">
              Select an enrolled course below to begin interactive video learning.
            </p>
          </div>
          <Link
            href="/student/courses"
            className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
          >
            Browse My Courses
          </Link>
        </div>
      )}

      {/* 3. Enrolled Courses Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-amber-400" />
            <span>My Enrolled Courses ({enrolledCourses.length})</span>
          </h2>
          <Link
            href="/student/courses"
            className="text-xs text-amber-400 hover:underline flex items-center gap-1 font-medium"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {enrolledCourses.length === 0 ? (
          <div className="p-8 rounded-xl bg-slate-900/60 border border-slate-800 text-center">
            <p className="text-sm text-slate-400">You are not enrolled in any individual courses yet.</p>
            <Link
              href="/courses"
              className="mt-3 inline-block px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
            >
              Explore Course Catalog
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {enrolledCourses.map((c: any) => (
              <div
                key={c.id}
                className="rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 transition-all p-5 flex flex-col justify-between shadow-md"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      {c.category}
                    </span>
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Valid until {new Date(c.expiresAt).toLocaleDateString()}
                    </span>
                  </div>
                  <h3 className="font-bold text-base text-white line-clamp-1">{c.title}</h3>

                  {/* Progress bar */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>{c.progressPercentage}% Completed</span>
                      <span>
                        {c.completedLectures} / {c.totalLectures} Lectures
                      </span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-amber-400 h-1.5 rounded-full"
                        style={{ width: `${c.progressPercentage}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-800/80 flex items-center justify-between">
                  <Link
                    href={`/lms/course/${c.id}`}
                    className="w-full text-center px-4 py-2 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-200 text-xs font-bold transition-colors"
                  >
                    Continue Course &rarr;
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4. Enrolled Batches Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <span>My Classroom Batches ({enrolledBatches.length})</span>
          </h2>
        </div>

        {enrolledBatches.length === 0 ? (
          <div className="p-8 rounded-xl bg-slate-900/60 border border-slate-800 text-center">
            <p className="text-sm text-slate-400">No active batch enrollments found.</p>
            <Link
              href="/batches"
              className="mt-3 inline-block px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
            >
              Explore Classroom Batches
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {enrolledBatches.map((b: any) => (
              <div
                key={b.id}
                className="rounded-xl bg-slate-900 border border-slate-800 p-5 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                      {b.targetExam || 'Academic Batch'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Access valid to: {new Date(b.expiresAt).toLocaleDateString()}
                    </span>
                  </div>
                  <h3 className="font-bold text-lg text-white">{b.name}</h3>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>Batch Progress: {b.progressPercentage}%</span>
                      <span>
                        {b.completedLectures} / {b.totalLectures} Complete
                      </span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-emerald-400 h-1.5 rounded-full"
                        style={{ width: `${b.progressPercentage}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between">
                  <Link
                    href={`/lms/batch/${b.id}`}
                    className="w-full text-center px-4 py-2 rounded-lg bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-slate-200 text-xs font-bold transition-colors"
                  >
                    Enter Batch Classroom &rarr;
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. Split Section: Daily New Lectures & Announcements */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Daily New Lectures Feed */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Clock className="w-5 h-5 text-amber-400" />
            <span>Daily New Lectures</span>
          </h2>

          <div className="rounded-xl bg-slate-900 border border-slate-800 divide-y divide-slate-800/80">
            {dailyNewLectures.length === 0 ? (
              <p className="text-xs text-slate-400 p-6 text-center">
                All up to date! New lectures will appear here as faculty uploads them.
              </p>
            ) : (
              dailyNewLectures.map((lec: any) => (
                <div
                  key={lec.id}
                  className="p-4 flex items-center justify-between gap-4 hover:bg-slate-850 transition-colors"
                >
                  <div className="space-y-1">
                    <h4 className="text-sm font-semibold text-slate-200 leading-tight">
                      {lec.title}
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      {lec.topic?.chapter?.subject?.course?.title ||
                        lec.topic?.chapter?.subject?.batch?.name}{' '}
                      • {Math.floor(lec.durationSec / 60)} mins
                    </p>
                  </div>
                  <Link
                    href={`/lms/lecture/${lec.id}`}
                    className="shrink-0 px-3 py-1.5 rounded bg-amber-500/20 hover:bg-amber-500 text-amber-400 hover:text-slate-950 text-xs font-bold transition-colors"
                  >
                    Watch Now
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Batch Announcements */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-amber-400" />
            <span>Faculty Announcements</span>
          </h2>

          <div className="rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-3">
            {announcements.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No active announcements for your batches right now.
              </p>
            ) : (
              announcements.map((a: any) => (
                <div
                  key={a.id}
                  className="p-3.5 rounded-lg bg-slate-800/40 border border-slate-700/50 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-300">{a.title}</span>
                    <span className="text-[10px] text-slate-500">
                      {new Date(a.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{a.content}</p>
                  {a.batchName && (
                    <span className="text-[10px] text-slate-400 block pt-1">
                      Batch: {a.batchName}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 6. Study Materials Quick Access */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <FileText className="w-5 h-5 text-amber-400" />
          <span>Curriculum Study Materials (View-Only)</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {studyMaterials.length === 0 ? (
            <p className="text-xs text-slate-400 col-span-full p-6 text-center rounded-xl bg-slate-900 border border-slate-800">
              No lecture notes or sheets attached to current lessons.
            </p>
          ) : (
            studyMaterials.map((mat: any) => (
              <div
                key={mat.id}
                className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <div className="p-2.5 rounded-lg bg-amber-500/10 text-amber-400 shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="overflow-hidden">
                    <h4 className="text-xs font-bold text-slate-200 truncate">{mat.title}</h4>
                    <p className="text-[10px] text-slate-400 truncate">
                      {mat.lecture?.title} • {mat.fileSizeMb} MB
                    </p>
                  </div>
                </div>
                <Link
                  href={`/lms/lecture/${mat.lecture?.id}?tab=notes`}
                  className="shrink-0 px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
                >
                  View
                </Link>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
