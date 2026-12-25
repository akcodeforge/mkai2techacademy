import React from 'react';
import Link from 'next/link';
import {
  Code,
  Palette,
  Atom,
  Stethoscope,
  Monitor,
  GraduationCap,
  ArrowRight
} from 'lucide-react';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';

interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

interface CourseCategoriesProps {
  categories?: CategoryItem[];
}

export default async function CourseCategories({ categories }: CourseCategoriesProps) {
  const cms = await getPublishedSiteSection('home_course_categories', {
    subtitle: 'Specialized Learning Streams',
    heading: 'Browse by Course Category',
    description:
      'Choose from our primary academic and professional tracks designed to build conceptual depth and practical mastery.',
    displayLimit: 6,
    isVisible: true,
  });

  if (cms.isVisible === false) return null;

  const limit = Number(cms.displayLimit) > 0 ? Math.min(12, Number(cms.displayLimit)) : 6;

  // The 6 Approved Categories per PRD §5
  const defaultCategories = [
    {
      name: 'Web Development & Designing',
      slug: 'web-development-designing',
      description: 'Front-end, back-end, React, Next.js, full-stack architectures & APIs.',
      icon: Code,
      badge: 'High Demand',
    },
    {
      name: 'Graphic Designing',
      slug: 'graphic-designing',
      description: 'UI/UX design systems, Figma, Adobe Photoshop, Illustrator & branding.',
      icon: Palette,
      badge: 'Creative Track',
    },
    {
      name: 'JEE Preparation',
      slug: 'jee-preparation',
      description: 'Engineering entrance coaching for JEE Main & Advanced by IIT alumni.',
      icon: Atom,
      badge: 'Top Faculty',
    },
    {
      name: 'NEET Preparation',
      slug: 'neet-preparation',
      description: 'Medical entrance coaching with comprehensive NCERT Biology & Physics.',
      icon: Stethoscope,
      badge: 'Medical Lead',
    },
    {
      name: 'Computer Courses',
      slug: 'computer-courses',
      description: 'Computer foundations, Python programming, database SQL & productivity.',
      icon: Monitor,
      badge: 'Foundation',
    },
    {
      name: 'Academic Courses',
      slug: 'academic-courses',
      description: 'Class 9–12 foundation coaching aligned with CBSE, ICSE & UP Board.',
      icon: GraduationCap,
      badge: 'Board Prep',
    },
  ];

  return (
    <section className="py-20 bg-cream-50/70 border-b border-navy-100/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-navy-800 bg-navy-100/70 px-3 py-1 rounded-full">
            {cms.subtitle}
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-navy-900 tracking-tight">
            {cms.heading}
          </h2>
          <p className="text-base text-gray-600">
            {cms.description}
          </p>
        </div>

        {/* 6 Category Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {defaultCategories.slice(0, limit).map((cat) => {
            const Icon = cat.icon;
            return (
              <Link
                key={cat.slug}
                href={`/courses?category=${cat.slug}`}
                className="group relative bg-white p-7 rounded-2xl border border-navy-100 hover:border-gold-400/80 shadow-xs hover:shadow-lg transition-all duration-300 flex flex-col justify-between text-left"
              >
                <div>
                  <div className="flex items-center justify-between mb-5">
                    <div className="w-12 h-12 rounded-xl bg-navy-50 group-hover:bg-navy-900 flex items-center justify-center text-navy-800 group-hover:text-gold-400 transition-colors">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-gold-100 text-gold-700">
                      {cat.badge}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold text-navy-900 group-hover:text-burgundy-800 transition-colors mb-2">
                    {cat.name}
                  </h3>

                  <p className="text-xs text-gray-600 leading-relaxed mb-6">
                    {cat.description}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-navy-800 group-hover:text-burgundy-700 transition-colors">
                  <span>Explore Stream</span>
                  <ArrowRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
