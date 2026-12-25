import React from 'react';
import Link from 'next/link';
import { getSessionUser } from '@/lib/auth/session';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import {
  Compass,
  Target,
  Sparkles,
  MapPin,
  Calendar,
  ShieldCheck,
  GraduationCap,
  ArrowRight,
  BookOpen,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function AboutUsPage() {
  const user = await getSessionUser();
  const about = await getPublishedSiteSection('about_page', {
    heading: 'Established 2024 • Lucknow, UP',
    intro: '',
  });
  return (
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900 text-left">
      <GlobalNavbar user={user} />

      <main className="flex-1">
        {/* Hero Banner */}
        <section className="bg-navy-900 text-white py-16 sm:py-24 border-b border-navy-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl space-y-6">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-bold uppercase tracking-wider px-3.5 py-1.5 rounded-full bg-gold-400 text-navy-900">
                  {about.heading}
                </span>
                <span className="text-xs font-semibold text-gray-300 italic">
                  “Give Us Chance To Improve Your Life”
                </span>
              </div>

              <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-cream-50 leading-tight">
                Learn Today, <br />
                <span className="text-gold-400">Lead Tomorrow.</span>
              </h1>

              <p className="text-base sm:text-lg text-gray-300 leading-relaxed">
                M KAI² TECH ACADEMY was founded in Lucknow with a resolute mission: to provide rigorous, career-defining coaching and technical education free from corporate commercial gimmicks and inflated marketing claims.
              </p>
            </div>
          </div>
        </section>

        {/* Story & Heritage Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="space-y-6">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3 py-1 rounded-full w-fit">
                <MapPin className="w-3.5 h-3.5" />
                <span>Our Heritage in Lucknow</span>
              </div>

              <h2 className="text-3xl sm:text-4xl font-extrabold text-navy-900 leading-tight">
                Grounded in Real Classroom Excellence, Digitized for Serious Aspirants
              </h2>

              <p className="text-sm text-gray-600 leading-relaxed">
                Starting as an offline coaching centre in Lucknow, Uttar Pradesh in 2024, M KAI² TECH ACADEMY quickly earned the trust of local students and parents by prioritizing student comprehension over mass enrollment.
              </p>

              <p className="text-sm text-gray-600 leading-relaxed">
                Recognizing that countless students across Uttar Pradesh and India require structured, distraction-free digital education, we engineered our proprietary learning platform. Unlike generic marketplaces flooded with unvetted third-party videos, every lecture on our platform is produced and taught by our dedicated academic faculty.
              </p>

              <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-white rounded-2xl border border-navy-100 shadow-xs">
                  <span className="text-xs font-bold text-navy-900 block">Founded In</span>
                  <span className="text-lg font-black text-burgundy-800">2024</span>
                  <span className="text-[11px] text-gray-500 block mt-0.5">Lucknow, Uttar Pradesh</span>
                </div>
                <div className="p-4 bg-white rounded-2xl border border-navy-100 shadow-xs">
                  <span className="text-xs font-bold text-navy-900 block">Core Focus</span>
                  <span className="text-lg font-black text-burgundy-800">Concept Mastery</span>
                  <span className="text-[11px] text-gray-500 block mt-0.5">Tech & Entrance Coaching</span>
                </div>
              </div>
            </div>

            {/* Core Values Card */}
            <div className="bg-white rounded-3xl p-8 sm:p-10 border border-navy-100 shadow-xl space-y-6">
              <h3 className="text-xl font-extrabold text-navy-900">
                Our Non-Negotiable Guarantees
              </h3>

              <div className="space-y-5">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-navy-100 text-navy-900 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-navy-900">100% Genuine Faculty & Pedagogy</h4>
                    <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                      We never use proxy teachers or invented credentials. Every educator listed is actively involved in curriculum development and student query resolution.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-gold-100 text-gold-900 flex items-center justify-center shrink-0">
                    <Target className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-navy-900">Fair & Transparent Student Policies</h4>
                    <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                      Clear 14-day refund evaluation policy, official GST invoicing for every rupee paid, and no hidden subscription locks.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-900 flex items-center justify-center shrink-0">
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-navy-900">Distraction-Free LMS Environment</h4>
                    <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                      Structured LMS player with playback controls, view-only study notes, and single-device access enforcement to promote focused, disciplined learning.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Vision & Mission Statements */}
        <section className="bg-navy-900 text-white py-16 border-y border-navy-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
              <div className="bg-navy-800/80 p-8 rounded-3xl border border-navy-700/60 space-y-4">
                <div className="flex items-center gap-3">
                  <Compass className="w-6 h-6 text-gold-400" />
                  <h3 className="text-xl font-extrabold text-cream-50">Our Mission</h3>
                </div>
                <p className="text-sm text-gray-300 leading-relaxed">
                  To democratize access to premier engineering, medical, computer science, and creative arts instruction by combining experienced pedagogical leadership with affordable fee structures and state-of-the-art digital infrastructure.
                </p>
              </div>

              <div className="bg-navy-800/80 p-8 rounded-3xl border border-navy-700/60 space-y-4">
                <div className="flex items-center gap-3">
                  <Sparkles className="w-6 h-6 text-gold-400" />
                  <h3 className="text-xl font-extrabold text-cream-50">Our Vision</h3>
                </div>
                <p className="text-sm text-gray-300 leading-relaxed">
                  To establish M KAI² TECH ACADEMY as North India’s most reliable, result-oriented digital learning academy where student mastery and ethical academic mentorship take precedence over aggressive monetization.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Action CTA */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center space-y-6">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-navy-900">
            Ready to Begin Your Educational Journey?
          </h2>
          <p className="text-sm text-gray-600 max-w-xl mx-auto leading-relaxed">
            Browse our comprehensive self-paced courses or enroll in our structured cohort batches today.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/courses"
              className="px-6 py-3.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold transition-all shadow-md flex items-center gap-2"
            >
              <span>Explore All Courses</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              href="/batches"
              className="px-6 py-3.5 rounded-xl bg-white border border-navy-200 hover:bg-navy-50 text-navy-900 text-xs font-bold transition-all"
            >
              <span>Explore Batches</span>
            </Link>
          </div>
        </section>
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
