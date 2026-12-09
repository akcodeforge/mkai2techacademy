'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  Calendar,
  Layers,
  ArrowRight,
  Sparkles,
  BookOpen,
} from 'lucide-react';

export default function StudentCoursesPage() {
  const [activeTab, setActiveTab] = useState<'courses' | 'batches'>('courses');
  const [courses, setCourses] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchCourses();
  }, []);

  const fetchCourses = async () => {
    try {
      const res = await fetch('/api/student/courses');
      if (res.ok) {
        const json = await res.json();
        setCourses(json.data.courses || []);
        setBatches(json.data.batches || []);
      }
    } catch (err) {
      console.error('Error loading enrolled courses:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Retrieving your enrolled curriculum...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white">
          My Enrolled Courses & Batches
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Access your enrolled learning programs, track chapter completions, and enter live virtual classrooms.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-3 border-b border-slate-800 pb-3">
        <button
          onClick={() => setActiveTab('courses')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'courses'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Self-Paced Courses ({courses.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('batches')}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition-all ${
            activeTab === 'batches'
              ? 'bg-amber-500 text-slate-950 shadow-md'
              : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Classroom Batches ({batches.length})</span>
        </button>
      </div>

      {/* Content */}
      {activeTab === 'courses' ? (
        courses.length === 0 ? (
          <div className="p-12 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-3">
            <GraduationCap className="w-10 h-10 text-slate-700 mx-auto" />
            <h3 className="text-base font-bold text-white">No Course Enrollments Found</h3>
            <p className="text-xs text-slate-400">
              Browse our course catalogue to enroll in full-stack programming and design masterclasses.
            </p>
            <Link
              href="/courses"
              className="mt-2 inline-block px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
            >
              Browse Courses
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {courses.map((course) => (
              <div
                key={course.id}
                className="rounded-2xl bg-slate-900 border border-slate-800 p-6 flex flex-col justify-between hover:border-slate-700 transition-all shadow-xl"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider bg-amber-500/10 px-2.5 py-0.5 rounded border border-amber-500/20">
                      {course.category}
                    </span>
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Valid to: {new Date(course.expiresAt).toLocaleDateString()}
                    </span>
                  </div>

                  <h3 className="font-bold text-lg text-white leading-snug">{course.title}</h3>
                  <p className="text-xs text-slate-400 line-clamp-2">{course.description}</p>

                  <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs">
                    <div>
                      <span className="text-slate-500 text-[10px] uppercase font-bold block">
                        Modules / Subjects
                      </span>
                      <span className="font-bold text-slate-200 text-sm mt-0.5 block flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5 text-amber-400" />
                        {course.subjectsCount} Subjects
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[10px] uppercase font-bold block">
                        Lectures Watched
                      </span>
                      <span className="font-bold text-slate-200 text-sm mt-0.5 block">
                        {course.completedLectures} / {course.totalLectures}
                      </span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between text-xs text-slate-400 font-medium">
                      <span>Course Progress</span>
                      <span className="text-amber-400 font-bold">{course.progressPercentage}%</span>
                    </div>
                    <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-amber-500 to-amber-400 h-2 rounded-full transition-all duration-500"
                        style={{ width: `${course.progressPercentage}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-800">
                  <Link
                    href={`/lms/course/${course.id}`}
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-md"
                  >
                    <span>Open Course Syllabus</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )
      ) : batches.length === 0 ? (
        <div className="p-12 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-3">
          <Sparkles className="w-10 h-10 text-slate-700 mx-auto" />
          <h3 className="text-base font-bold text-white">No Batch Enrollments Found</h3>
          <p className="text-xs text-slate-400">
            Join a guided coaching batch for JEE, NEET, or Foundation board preparations.
          </p>
          <Link
            href="/batches"
            className="mt-2 inline-block px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
          >
            Browse Batches
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {batches.map((batch) => (
            <div
              key={batch.id}
              className="rounded-2xl bg-slate-900 border border-slate-800 p-6 flex flex-col justify-between hover:border-slate-700 transition-all shadow-xl"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider bg-emerald-500/10 px-2.5 py-0.5 rounded border border-emerald-500/20">
                    {batch.targetExam || 'Batch'}
                  </span>
                  <span className="text-[11px] text-slate-400 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    Valid to: {new Date(batch.expiresAt).toLocaleDateString()}
                  </span>
                </div>

                <h3 className="font-bold text-lg text-white leading-snug">{batch.name}</h3>
                <p className="text-xs text-slate-400 line-clamp-2">{batch.description}</p>

                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs">
                  <div>
                    <span className="text-slate-500 text-[10px] uppercase font-bold block">
                      Subjects Included
                    </span>
                    <span className="font-bold text-slate-200 text-sm mt-0.5 block flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-emerald-400" />
                      {batch.subjectsCount} Subjects
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] uppercase font-bold block">
                      Completed Lectures
                    </span>
                    <span className="font-bold text-slate-200 text-sm mt-0.5 block">
                      {batch.completedLectures} / {batch.totalLectures}
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between text-xs text-slate-400 font-medium">
                    <span>Curriculum Progress</span>
                    <span className="text-emerald-400 font-bold">{batch.progressPercentage}%</span>
                  </div>
                  <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-gradient-to-r from-emerald-500 to-emerald-400 h-2 rounded-full transition-all duration-500"
                      style={{ width: `${batch.progressPercentage}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-800">
                <Link
                  href={`/lms/batch/${batch.id}`}
                  className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-md"
                >
                  <span>Enter Classroom Curriculum</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
