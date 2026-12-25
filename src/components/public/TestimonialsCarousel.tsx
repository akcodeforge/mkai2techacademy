'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Star, ChevronLeft, ChevronRight, Quote } from 'lucide-react';

export interface TestimonialItem {
  id: string;
  studentName: string;
  courseOrBatch: string;
  feedback: string;
  rating: number | null;
  photoUrl: string | null;
  order: number;
  isActive: boolean;
}

interface TestimonialsCarouselProps {
  testimonials: TestimonialItem[];
  cms?: {
    subtitle?: string;
    heading?: string;
    description?: string;
    isVisible?: boolean;
    displayLimit?: number;
  };
}

export default function TestimonialsCarousel({ testimonials, cms }: TestimonialsCarouselProps) {
  const limit = cms?.displayLimit && Number(cms.displayLimit) > 0 ? Math.min(24, Number(cms.displayLimit)) : 24;
  const activeTestimonials = testimonials.filter((t) => t.isActive).slice(0, limit);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  // Auto-loop every ~2.5 seconds per PRD §5
  useEffect(() => {
    if (isPaused || activeTestimonials.length <= 1) return;

    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % activeTestimonials.length);
    }, 2500);

    return () => clearInterval(timer);
  }, [isPaused, activeTestimonials.length]);

  if (cms?.isVisible === false) return null;

  if (activeTestimonials.length === 0) {
    return (
      <section className="py-20 bg-cream-50/60 border-b border-navy-100/60">
        <div className="max-w-4xl mx-auto px-4 text-center space-y-4">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3.5 py-1.5 rounded-full">
            {cms?.subtitle || 'Student Feedback & Reviews'}
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-navy-900">
            {cms?.heading || 'Student Testimonials'}
          </h2>
          <div className="p-8 bg-white rounded-3xl border border-navy-100 shadow-xs max-w-2xl mx-auto space-y-2">
            <p className="text-sm font-semibold text-navy-900">
              Verified Student Testimonials in Curation
            </p>
            <p className="text-xs text-gray-600 leading-relaxed">
              M KAI² TECH ACADEMY does not publish fabricated reviews. All testimonials are subject to verified enrollment records and formal written consent from participating students before publication.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const prevSlide = () => {
    setCurrentIndex((prev) => (prev - 1 + activeTestimonials.length) % activeTestimonials.length);
  };

  const nextSlide = () => {
    setCurrentIndex((prev) => (prev + 1) % activeTestimonials.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (touchStartX.current - touchEndX.current > 50) {
      nextSlide();
    }
    if (touchStartX.current - touchEndX.current < -50) {
      prevSlide();
    }
  };

  const current = activeTestimonials[currentIndex];

  return (
    <section
      className="py-24 bg-white border-b border-navy-100/60"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-12 space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3.5 py-1.5 rounded-full">
            Genuine Student Feedback
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-navy-900 tracking-tight">
            What Our Enrolled Students Say
          </h2>
          <p className="text-sm text-gray-500">
            Real feedback from students studying in our Lucknow classroom and online cohorts.
          </p>
        </div>

        {/* Carousel Container */}
        <div
          className="relative bg-cream-50/70 rounded-3xl p-8 sm:p-12 border border-navy-100 shadow-sm transition-all text-left"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <Quote className="absolute top-6 right-8 w-12 h-12 text-gold-300/40 pointer-events-none" />

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 mb-6">
            <div className="w-16 h-16 rounded-2xl overflow-hidden bg-navy-100 border-2 border-navy-200 shrink-0">
              {current.photoUrl ? (
                <img
                  src={current.photoUrl}
                  alt={current.studentName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-bold text-navy-900 text-lg">
                  {current.studentName.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xl font-bold text-navy-900 leading-snug">
                {current.studentName}
              </h3>
              <p className="text-xs text-burgundy-800 font-semibold">
                {current.courseOrBatch}
              </p>
              {current.rating && (
                <div className="flex items-center gap-1 mt-1">
                  {[...Array(current.rating)].map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-gold-400 text-gold-400" />
                  ))}
                </div>
              )}
            </div>
          </div>

          <p className="text-base sm:text-lg text-gray-700 italic leading-relaxed">
            “{current.feedback}”
          </p>

          {/* Controls & Dots */}
          <div className="mt-8 pt-6 border-t border-navy-100/60 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                onClick={prevSlide}
                aria-label="Previous testimonial"
                className="p-2 rounded-lg bg-white border border-gray-200 hover:bg-navy-50 text-navy-900 transition-colors focus:outline-none"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={nextSlide}
                aria-label="Next testimonial"
                className="p-2 rounded-lg bg-white border border-gray-200 hover:bg-navy-50 text-navy-900 transition-colors focus:outline-none"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {activeTestimonials.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setCurrentIndex(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-2 rounded-full transition-all ${
                    currentIndex === idx ? 'w-6 bg-navy-900' : 'w-2 bg-gray-300'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
