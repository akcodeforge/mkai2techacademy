import React from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, Sparkles, CheckCircle2 } from 'lucide-react';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';

export default async function HeroSection() {
  const hero = await getPublishedSiteSection('home_hero', {
    heading: 'Empowering Next-Gen',
    subtitle: 'Lucknow, Uttar Pradesh • Estd. 2024',
    description: '',
    ctaLabel: '',
    ctaHref: '/courses',
  });
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-cream-50 via-cream-100 to-cream-200/60 pt-12 pb-20 md:pt-20 md:pb-32 border-b border-navy-100/60">
      {/* Background Decorative Blur */}
      <div className="absolute top-0 right-0 -mr-24 -mt-24 w-96 h-96 rounded-full bg-gold-100/60 blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 -ml-24 -mb-24 w-96 h-96 rounded-full bg-burgundy-100/50 blur-3xl pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
          {/* Left Column: Headline & Supporting Copy */}
          <div className="lg:col-span-7 space-y-6 text-left">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-navy-50 border border-navy-200/80 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-gold-500 animate-pulse" />
              <span className="text-xs font-bold uppercase tracking-wider text-navy-800">
                {hero.subtitle}
              </span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-navy-900 tracking-tight leading-[1.12]">
              {hero.heading} <br className="hidden sm:inline" />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-navy-900 via-burgundy-800 to-burgundy-700">
                Tech & Academic Leaders
              </span>
            </h1>

            <p className="text-xl sm:text-2xl font-serif italic text-burgundy-800 font-semibold">
              “Give Us Chance To Improve Your Life”
            </p>

            <p className="text-base sm:text-lg text-gray-700 leading-relaxed max-w-2xl">
              From our offline foundation in Lucknow to high-yield online coaching. Master Web Development, Graphic Design, and crack JEE & NEET entrance exams with proven subject mentors.
            </p>

            {/* CTAs */}
            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
              <Link
                href="/courses"
                className="flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold text-base shadow-lg shadow-navy-900/20 hover:shadow-xl transition-all"
              >
                <span>Explore Courses</span>
                <ArrowRight className="w-5 h-5 text-gold-400" />
              </Link>
              <Link
                href="/batches"
                className="flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-white hover:bg-navy-50 text-navy-900 border-2 border-navy-200 font-bold text-base transition-colors shadow-xs"
              >
                <BookOpen className="w-5 h-5 text-navy-700" />
                <span>View Live Batches</span>
              </Link>
            </div>

            {/* Trust Highlights */}
            <div className="pt-4 flex flex-wrap items-center gap-6 text-xs sm:text-sm font-semibold text-gray-600">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Verified GST Invoicing</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>High-Yield Recorded LMS</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>14-Day Refund Guarantee</span>
              </div>
            </div>
          </div>

          {/* Right Column: Visual with Floating Elements (No stats panel below hero!) */}
          <div className="lg:col-span-5 relative flex justify-center">
            <div className="relative w-full max-w-md aspect-4/5 rounded-3xl overflow-hidden shadow-2xl border-4 border-white bg-navy-900">
              <img
                src="https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=800&q=80"
                alt="M KAI² TECH ACADEMY Students Learning"
                className="w-full h-full object-cover opacity-90 hover:scale-105 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-navy-900/80 via-transparent to-transparent" />

              {/* Overlay Badge */}
              <div className="absolute bottom-6 left-6 right-6 text-white text-left">
                <span className="text-xs uppercase tracking-widest text-gold-400 font-bold block mb-1">
                  Offline & Online Institute
                </span>
                <p className="text-sm font-medium text-cream-100">
                  Comprehensive classroom & digital learning under one academy roof.
                </p>
              </div>
            </div>

            {/* Floating Card 1: Expert Mentors */}
            <div className="absolute -top-4 -left-6 bg-white/95 backdrop-blur-md p-3.5 rounded-2xl shadow-xl border border-navy-100 hidden sm:flex items-center gap-3 animate-float">
              <div className="w-10 h-10 rounded-xl bg-burgundy-50 flex items-center justify-center text-burgundy-700 font-bold">
                <Sparkles className="w-5 h-5 text-burgundy-700" />
              </div>
              <div className="text-left">
                <p className="text-xs text-gray-500 font-medium">Classroom to Cloud</p>
                <p className="text-sm font-bold text-navy-900">Expert Faculty Guidance</p>
              </div>
            </div>

            {/* Floating Card 2: LMS Access */}
            <div className="absolute -bottom-6 -right-6 bg-white/95 backdrop-blur-md p-4 rounded-2xl shadow-xl border border-navy-100 hidden sm:flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gold-100 flex items-center justify-center text-gold-700 font-bold">
                100%
              </div>
              <div className="text-left">
                <p className="text-xs text-gray-500 font-medium">Structured Curriculum</p>
                <p className="text-sm font-bold text-navy-900">View-Only Study Notes</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
