import React from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, Sparkles, CheckCircle2 } from 'lucide-react';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import { isSafePublicUrl, type SectionButton } from '@/lib/cms/sectionTypes';

export default async function HeroSection() {
  const hero = await getPublishedSiteSection('home_hero', {
    heading: 'Empowering Next-Gen',
    headingHighlight: 'Tech & Academic Leaders',
    subtitle: 'Lucknow, Uttar Pradesh • Estd. 2024',
    motto: '“Give Us Chance To Improve Your Life”',
    description:
      'From our offline foundation in Lucknow to high-yield online coaching. Master Web Development, Graphic Design, and crack JEE & NEET entrance exams with proven subject mentors.',
    imageUrl:
      'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=800&q=80',
    ctaLabel: 'Explore Courses',
    ctaHref: '/courses',
    secondaryCtaLabel: 'View Live Batches',
    secondaryCtaHref: '/batches',
    buttons: [] as SectionButton[],
    overlayBadgeLabel: 'Offline & Online Institute',
    overlayBadgeText: 'Comprehensive classroom & digital learning under one academy roof.',
    trustHighlights: [
      'Verified GST Invoicing',
      'High-Yield Recorded LMS',
      '14-Day Refund Guarantee',
    ],
    backgroundColor: '',
  });

  const safeImageUrl = isSafePublicUrl(hero.imageUrl)
    ? hero.imageUrl
    : 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=800&q=80';

  const primaryBtn =
    Array.isArray(hero.buttons) && hero.buttons[0]?.label && isSafePublicUrl(hero.buttons[0]?.url)
      ? hero.buttons[0]
      : { label: hero.ctaLabel || 'Explore Courses', url: isSafePublicUrl(hero.ctaHref) ? hero.ctaHref : '/courses' };

  const secondaryBtn =
    Array.isArray(hero.buttons) && hero.buttons[1]?.label && isSafePublicUrl(hero.buttons[1]?.url)
      ? hero.buttons[1]
      : {
          label: hero.secondaryCtaLabel || 'View Live Batches',
          url: isSafePublicUrl(hero.secondaryCtaHref) ? hero.secondaryCtaHref : '/batches',
        };

  const trustItems =
    Array.isArray(hero.trustHighlights) && hero.trustHighlights.length > 0
      ? hero.trustHighlights
      : ['Verified GST Invoicing', 'High-Yield Recorded LMS', '14-Day Refund Guarantee'];

  return (
    <section
      style={hero.backgroundColor ? { backgroundColor: hero.backgroundColor } : undefined}
      className="relative overflow-hidden bg-gradient-to-b from-cream-50 via-cream-100 to-cream-200/60 pt-12 pb-20 md:pt-20 md:pb-32 border-b border-navy-100/60"
    >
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
              {hero.headingHighlight ? (
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-navy-900 via-burgundy-800 to-burgundy-700">
                  {hero.headingHighlight}
                </span>
              ) : null}
            </h1>

            {hero.motto ? (
              <p className="text-xl sm:text-2xl font-serif italic text-burgundy-800 font-semibold">
                {hero.motto}
              </p>
            ) : null}

            {hero.description ? (
              <p className="text-base sm:text-lg text-gray-700 leading-relaxed max-w-2xl">
                {hero.description}
              </p>
            ) : null}

            {/* CTAs */}
            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
              <Link
                href={primaryBtn.url}
                className="flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold text-base shadow-lg shadow-navy-900/20 hover:shadow-xl transition-all"
              >
                <span>{primaryBtn.label}</span>
                <ArrowRight className="w-5 h-5 text-gold-400" />
              </Link>
              <Link
                href={secondaryBtn.url}
                className="flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-white hover:bg-navy-50 text-navy-900 border-2 border-navy-200 font-bold text-base transition-colors shadow-xs"
              >
                <BookOpen className="w-5 h-5 text-navy-700" />
                <span>{secondaryBtn.label}</span>
              </Link>
            </div>

            {/* Trust Highlights */}
            <div className="pt-4 flex flex-wrap items-center gap-6 text-xs sm:text-sm font-semibold text-gray-600">
              {trustItems.map((item, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Visual with Floating Elements (No stats panel below hero!) */}
          <div className="lg:col-span-5 relative flex justify-center">
            <div className="relative w-full max-w-md aspect-4/5 rounded-3xl overflow-hidden shadow-2xl border-4 border-white bg-navy-900">
              <img
                src={safeImageUrl}
                alt="M KAI² TECH ACADEMY Students Learning"
                className="w-full h-full object-cover opacity-90 hover:scale-105 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-navy-900/80 via-transparent to-transparent" />

              {/* Overlay Badge */}
              <div className="absolute bottom-6 left-6 right-6 text-white text-left">
                <span className="text-xs uppercase tracking-widest text-gold-400 font-bold block mb-1">
                  {hero.overlayBadgeLabel}
                </span>
                <p className="text-sm font-medium text-cream-100">
                  {hero.overlayBadgeText}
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
