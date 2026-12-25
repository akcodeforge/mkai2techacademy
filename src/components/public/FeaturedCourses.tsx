import React from 'react';
import Link from 'next/link';
import { Clock, ArrowRight, Check, Award } from 'lucide-react';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';

export interface CourseCardData {
  id: string;
  title: string;
  slug: string;
  description: string;
  category: {
    name: string;
    slug: string;
  };
  basePrice: number;
  discountedPrice: number | null;
  validityType: string;
  learningOutcomes: string[] | string | null;
}

interface FeaturedCoursesProps {
  courses: CourseCardData[];
  isUnavailable?: boolean;
}

export default async function FeaturedCourses({ courses, isUnavailable = false }: FeaturedCoursesProps) {
  const cms = await getPublishedSiteSection('home_featured_courses', {
    subtitle: 'Recommended Curriculum',
    heading: 'Featured Programs & Courses',
    description:
      'Industry-aligned technical skill tracks and structured entrance exam programs designed by senior educators.',
    ctaLabel: 'View All Courses',
    ctaHref: '/courses',
    displayLimit: 6,
    isVisible: true,
  });

  if (cms.isVisible === false) return null;

  const limit = Number(cms.displayLimit) > 0 ? Math.min(24, Number(cms.displayLimit)) : 6;

  const formatValidity = (type: string) => {
    switch (type) {
      case 'DAYS_30': return '30 Days Access';
      case 'MONTHS_3': return '3 Months Access';
      case 'MONTHS_6': return '6 Months Access';
      case 'YEAR_1': return '1 Year Access';
      case 'LIFETIME': return 'Lifetime Access';
      default: return 'Full Term Access';
    }
  };

  return (
    <section className="py-20 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 text-left">
          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3 py-1 rounded-full">
              {cms.subtitle}
            </span>
            <h2 className="text-3xl md:text-4xl font-black text-navy-900 tracking-tight">
              {cms.heading}
            </h2>
            <p className="text-base text-gray-600 max-w-xl">
              {cms.description}
            </p>
          </div>
          <Link
            href={cms.ctaHref || '/courses'}
            className="mt-4 md:mt-0 inline-flex items-center gap-1.5 text-sm font-bold text-navy-900 hover:text-burgundy-700 transition-colors"
          >
            <span>{cms.ctaLabel || 'View All Courses'}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* 4 to 6 Course Cards Grid */}
        {courses.length === 0 ? (
          <div className="p-8 rounded-2xl border border-navy-100 bg-cream-50/60 text-center space-y-2 max-w-2xl mx-auto">
            <p className="text-sm font-bold text-navy-900">
              {isUnavailable
                ? 'Featured Catalog Temporarily Unavailable'
                : 'No Featured Programs Available'}
            </p>
            <p className="text-xs text-gray-600 leading-relaxed">
              {isUnavailable
                ? 'We are experiencing a temporary catalog connection issue. Please check back shortly or explore our course tracks below.'
                : 'Published featured programs will appear here once curated by faculty.'}
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {courses.slice(0, limit).map((course) => {
            let outcomes: string[] = [];
            try {
              outcomes = Array.isArray(course.learningOutcomes)
                ? course.learningOutcomes
                : JSON.parse(course.learningOutcomes || '[]');
            } catch {
              outcomes = [];
            }

            return (
              <div
                key={course.id}
                className="flex flex-col bg-cream-50/60 rounded-2xl border border-navy-100 hover:border-gold-300 shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden group text-left"
              >
                {/* Header Tag & Title */}
                <div className="p-6 flex-1 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-navy-100/70 text-navy-800">
                        {course.category.name}
                      </span>
                      <div className="flex items-center gap-1 text-xs text-gray-500 font-medium">
                        <Clock className="w-3.5 h-3.5 text-navy-600" />
                        <span>{formatValidity(course.validityType)}</span>
                      </div>
                    </div>

                    <h3 className="text-xl font-bold text-navy-900 group-hover:text-burgundy-800 transition-colors leading-snug">
                      {course.title}
                    </h3>

                    <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                      {course.description}
                    </p>
                  </div>

                  {/* Key Outcomes */}
                  {outcomes.length > 0 && (
                    <div className="mt-5 pt-4 border-t border-navy-100/60 space-y-2">
                      <p className="text-xs font-bold text-navy-900 uppercase tracking-wider">
                        What you’ll learn:
                      </p>
                      <ul className="space-y-1.5">
                        {outcomes.slice(0, 2).map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-xs text-gray-700">
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span className="line-clamp-1">{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Card Footer: Pricing & CTA */}
                <div className="px-6 py-4 bg-white border-t border-navy-100 flex items-center justify-between">
                  <div>
                    {course.discountedPrice ? (
                      <div className="flex items-baseline gap-2">
                        <span className="text-lg font-black text-navy-900">
                          ₹{course.discountedPrice.toLocaleString('en-IN')}
                        </span>
                        <span className="text-xs text-gray-400 line-through">
                          ₹{course.basePrice.toLocaleString('en-IN')}
                        </span>
                      </div>
                    ) : (
                      <span className="text-lg font-black text-navy-900">
                        ₹{course.basePrice.toLocaleString('en-IN')}
                      </span>
                    )}
                    <span className="text-[10px] text-gray-500 block font-medium">
                      Excl. GST (Verified at billing)
                    </span>
                  </div>

                  <Link
                    href={`/courses/${course.slug}`}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 hover:bg-burgundy-800 text-white text-xs font-bold transition-colors"
                  >
                    <span>Details</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
        )}
      </div>
    </section>
  );
}
