'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Sparkles, Tag, ArrowRight } from 'lucide-react';

interface OfferItem {
  id: string;
  badge: string;
  title: string;
  description: string;
  code: string;
  discount: string;
  ctaText: string;
  ctaLink: string;
}

interface SectionCmsProps {
  subtitle?: string;
  heading?: string;
  description?: string;
  isVisible?: boolean;
  displayLimit?: number;
}

export default function SpecialOffersCarousel({ cms }: { cms?: SectionCmsProps } = {}) {
  const defaultOffers: OfferItem[] = [
    {
      id: 'offer-1',
      badge: 'Inaugural Launch Offer',
      title: 'Flat 25% Off on All Annual Entrance Batches',
      description: 'Enroll in JEE Master Batch 2027 or NEET Achievers 2027 and get structured full-year coaching.',
      code: 'MKAN25',
      discount: '25% Instant Off',
      ctaText: 'Claim Batch Offer',
      ctaLink: '/batches',
    },
    {
      id: 'offer-2',
      badge: 'Tech Career Track',
      title: 'Full Stack Web & UI/UX Design Combo Privilege',
      description: 'Kickstart your engineering career with industry-proven instructors and production portfolio building.',
      code: 'DEVCAREER',
      discount: '₹3,000 Off',
      ctaText: 'Explore Tech Courses',
      ctaLink: '/courses',
    },
    {
      id: 'offer-3',
      badge: 'Referral Double Reward',
      title: 'Refer a Classmate, Both Get ₹500 Reward Credit',
      description: 'Share your verified referral code from your student dashboard and earn non-expiring course credits.',
      code: 'REFER500',
      discount: '₹500 Reward',
      ctaText: 'View Referral Rules',
      ctaLink: '/student/referrals',
    },
  ];

  const limit = cms?.displayLimit && Number(cms.displayLimit) > 0 ? Math.min(12, Number(cms.displayLimit)) : defaultOffers.length;
  const offers = defaultOffers.slice(0, limit);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  // Auto-loop every 3 seconds (PRD §5)
  useEffect(() => {
    if (isPaused) return;

    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % offers.length);
    }, 3000);

    return () => clearInterval(timer);
  }, [isPaused, offers.length]);

  const prevSlide = () => {
    setCurrentIndex((prev) => (prev - 1 + offers.length) % offers.length);
  };

  const nextSlide = () => {
    setCurrentIndex((prev) => (prev + 1) % offers.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (touchStartX.current - touchEndX.current > 50) {
      nextSlide(); // Swiped left
    }
    if (touchStartX.current - touchEndX.current < -50) {
      prevSlide(); // Swiped right
    }
  };

  if (cms?.isVisible === false) return null;

  const currentOffer = offers[currentIndex];

  return (
    <section
      className="py-14 bg-navy-900 text-white relative overflow-hidden"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Decorative Background Elements */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-burgundy-900/40 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-gold-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-gold-400" />
            <h2 className="text-xs font-bold uppercase tracking-widest text-gold-400">
              Active Special Offers & Schemes (Auto-updates every 3s)
            </h2>
          </div>

          {/* Carousel Arrows */}
          <div className="flex items-center gap-2">
            <button
              onClick={prevSlide}
              aria-label="Previous offer"
              className="p-2 rounded-full bg-navy-800 hover:bg-navy-700 text-cream-100 transition-colors focus:outline-none"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              onClick={nextSlide}
              aria-label="Next offer"
              className="p-2 rounded-full bg-navy-800 hover:bg-navy-700 text-cream-100 transition-colors focus:outline-none"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Carousel Slide Card with touch swipe */}
        <div
          className="relative bg-gradient-to-r from-navy-800 via-navy-800/90 to-burgundy-950/80 rounded-3xl p-6 sm:p-10 border border-navy-700 shadow-2xl transition-all duration-500 text-left"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <span className="inline-block text-xs font-black uppercase tracking-wider px-3 py-1 rounded-full bg-gold-400/20 text-gold-300 border border-gold-400/30">
                {currentOffer.badge}
              </span>

              <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {currentOffer.title}
              </h3>

              <p className="text-sm text-gray-300 leading-relaxed">
                {currentOffer.description}
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-navy-950/80 border border-dashed border-gold-400/60 text-xs font-mono font-bold text-gold-300">
                  <Tag className="w-3.5 h-3.5 text-gold-400" />
                  <span>Use Code: {currentOffer.code}</span>
                </div>
                <span className="text-xs font-semibold text-emerald-400">
                  ✓ {currentOffer.discount}
                </span>
              </div>
            </div>

            <div className="shrink-0 w-full md:w-auto">
              <Link
                href={currentOffer.ctaLink}
                className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-gold-500 hover:bg-gold-400 text-navy-900 font-extrabold text-sm shadow-md transition-all hover:scale-105"
              >
                <span>{currentOffer.ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Dots Indicator */}
          <div className="mt-8 flex items-center justify-center gap-2">
            {offers.map((_, idx) => (
              <button
                key={idx}
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Go to slide ${idx + 1}`}
                className={`h-2 rounded-full transition-all ${
                  currentIndex === idx ? 'w-8 bg-gold-400' : 'w-2 bg-navy-700'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
