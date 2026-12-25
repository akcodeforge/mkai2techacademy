import React from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import { getSessionUser } from '@/lib/auth/session';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import {
  Sparkles,
  PlayCircle,
  FileText,
  Lock,
  ShieldCheck,
  CheckCircle2,
  LogIn,
  ArrowRight,
  Eye,
  Video,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function FreeLearningPage() {
  const user = await getSessionUser();
  const cms = await getPublishedSiteSection('free_learning_page', {
    subtitle: 'Open Access Lessons',
    heading: 'Free Learning Library',
    description: 'Preview recorded demo lessons and free study resources curated by our faculty.',
    displayLimit: 50,
  });
  const limit = Number(cms.displayLimit) > 0 ? Math.min(100, Number(cms.displayLimit)) : 50;

  // Query free lectures and demo lessons
  const freeLectures = await prisma.lecture.findMany({
    where: {
      OR: [
        { isFreeLearning: true },
        { isDemo: true },
      ],
      isPublished: true,
      },
    include: {
      topic: {
        include: {
          chapter: {
            include: {
              subject: {
                include: {
                  course: true,
                  batch: true,
                },
              },
            },
          },
        },
      },
      materials: true,
    },
    take: limit,
    orderBy: { order: 'asc' },
  });

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs > 0 ? `${secs}s` : ''}`;
  };

  return (
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900 text-left">
      <GlobalNavbar user={user} />

      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 w-full">
        {/* Header Breadcrumb & Title */}
        <div className="text-center max-w-3xl mx-auto mb-12 space-y-4">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-gold-500" />
            <span>{cms.subtitle}</span>
          </span>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-navy-900 tracking-tight">
            {cms.heading}
          </h1>
          <p className="text-base text-gray-600 leading-relaxed">
            {cms.description}
          </p>
        </div>

        {/* Login Gate Banner if Not Logged In (PRD §5 & §8: Login Required) */}
        {!user && (
          <div className="mb-12 bg-white rounded-3xl p-8 border-2 border-gold-300 shadow-xl flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-center gap-5">
              <div className="w-14 h-14 rounded-2xl bg-gold-100 text-gold-900 flex items-center justify-center shrink-0">
                <Lock className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-navy-900">
                  Student Account Login Required to Stream Free Content
                </h2>
                <p className="text-xs text-gray-600 leading-relaxed max-w-xl">
                  To prevent unauthorized scraping and enforce our single-session stream protection, please sign in with your Google account. It takes 5 seconds and requires no credit card.
                </p>
              </div>
            </div>

            <Link
              href="/auth/login"
              className="px-6 py-3.5 rounded-xl bg-navy-900 hover:bg-burgundy-800 text-white text-xs font-bold transition-all shadow-md flex items-center gap-2 shrink-0"
            >
              <LogIn className="w-4 h-4 text-gold-400" />
              <span>Sign In with Google</span>
            </Link>
          </div>
        )}

        {/* Free Content Notice (PRD §8: View-only, downloads disabled, watermarked) */}
        <div className="mb-8 p-4 bg-navy-50 rounded-2xl border border-navy-100 flex flex-wrap items-center justify-between gap-4 text-xs text-navy-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-burgundy-700 shrink-0" />
            <span className="font-semibold">Security Notice:</span>
            <span className="text-gray-600">
              All video lectures and study notes are provided on a strictly view-only basis. Direct file downloading and unauthorized redistribution are strictly prohibited under Academy terms.
            </span>
          </div>
          <span className="text-[11px] font-bold text-burgundy-800 uppercase tracking-wider px-2.5 py-0.5 rounded bg-burgundy-100/60">
            PRD v1.0 Anti-Piracy Policy
          </span>
        </div>

        {/* Lectures List */}
        {freeLectures.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-3xl border border-navy-100 p-8 space-y-4">
            <Video className="w-12 h-12 text-navy-300 mx-auto" />
            <p className="text-base font-bold text-navy-900">New free learning modules are being uploaded.</p>
            <p className="text-xs text-gray-500">Please check back shortly or explore our featured courses.</p>
            <Link
              href="/courses"
              className="inline-block px-5 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold"
            >
              Browse Full Courses
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {freeLectures.map((lec) => {
              const courseTitle = lec.topic?.chapter?.subject?.course?.title || lec.topic?.chapter?.subject?.batch?.name || 'Academy Free Series';
              const subjectTitle = lec.topic?.chapter?.subject?.title || 'General Curriculum';

              return (
                <div
                  key={lec.id}
                  className="bg-white rounded-3xl border border-navy-100 shadow-xs hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col justify-between group"
                >
                  <div className="p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                        Free Access
                      </span>
                      <span className="text-xs text-gray-500 font-medium">
                        {formatDuration(lec.durationSec)}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] font-bold text-burgundy-700 uppercase tracking-wide block">
                        {subjectTitle}
                      </span>
                      <h2 className="text-lg font-bold text-navy-900 group-hover:text-burgundy-800 transition-colors leading-snug">
                        {lec.title}
                      </h2>
                      <p className="text-xs text-gray-500 font-medium">
                        From: {courseTitle}
                      </p>
                    </div>

                    {lec.materials.length > 0 && (
                      <div className="pt-3 border-t border-gray-100 space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block">
                          Included Study Notes:
                        </span>
                        {lec.materials.map((m) => (
                          <div key={m.id} className="flex items-center gap-2 text-xs text-navy-800 font-medium">
                            <FileText className="w-3.5 h-3.5 text-navy-600 shrink-0" />
                            <span className="truncate">{m.title}</span>
                            <span className="text-[10px] text-gray-400 ml-auto">(View-Only)</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Card Bottom CTA */}
                  <div className="p-6 bg-cream-50/50 border-t border-navy-50 flex items-center justify-between">
                    {user ? (
                      <Link
                        href={`/lms/lecture/${lec.id}`}
                        className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold transition-all shadow-xs"
                      >
                        <PlayCircle className="w-4 h-4 text-gold-400" />
                        <span>Watch Demo Lecture</span>
                      </Link>
                    ) : (
                      <Link
                        href="/auth/login"
                        className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-navy-900/90 hover:bg-navy-900 text-white text-xs font-bold transition-all shadow-xs"
                      >
                        <Lock className="w-3.5 h-3.5 text-gold-400" />
                        <span>Sign In to Watch</span>
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Upgrade Callout */}
        <div className="mt-16 bg-navy-900 text-white rounded-3xl p-8 sm:p-12 shadow-2xl">
          <div className="max-w-3xl mx-auto text-center space-y-5">
            <span className="text-xs font-bold uppercase tracking-wider text-gold-400 bg-navy-800 px-3 py-1 rounded-full">
              Full Program Enrollment
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-cream-50">
              Gain Complete Access to All Lectures, Notes & Faculty Mentorship
            </h2>
            <p className="text-sm text-gray-300 leading-relaxed">
              Our free modules provide a preview of our teaching methodology. Enrol in a complete course or cohort batch to unlock comprehensive topic coverage, doubt clarification tickets, and official certificates.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
              <Link
                href="/courses"
                className="px-6 py-3 rounded-xl bg-gold-400 hover:bg-gold-500 text-navy-900 text-xs font-bold transition-all shadow-md"
              >
                Explore Full Courses
              </Link>
              <Link
                href="/batches"
                className="px-6 py-3 rounded-xl bg-navy-800 hover:bg-navy-700 text-cream-50 text-xs font-bold transition-all border border-navy-700"
              >
                Join Cohort Batches
              </Link>
            </div>
          </div>
        </div>
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
