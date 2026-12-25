import React from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import { Search, Filter, X, Clock, ArrowRight, Check } from 'lucide-react';

export const dynamic = 'force-dynamic';

interface CoursesPageProps {
  searchParams: {
    q?: string;
    category?: string;
    price?: string;
    validity?: string;
    page?: string;
  };
}

export default async function CoursesPage({ searchParams }: CoursesPageProps) {
  const query = searchParams.q || '';
  const selectedCategory = searchParams.category || '';
  const selectedPrice = searchParams.price || '';
  const selectedValidity = searchParams.validity || '';
  const currentPage = parseInt(searchParams.page || '1', 10);
  const cms = await getPublishedSiteSection('courses_page', {
    subtitle: 'Academy Course Directory',
    heading: 'Explore All Courses',
    description:
      'Browse through individual technical and academic recorded courses. Learn from scratch or specialize in high-demand tracks.',
    pageSize: 6,
    showFilters: true,
  });
  const pageSize = Number(cms.pageSize) > 0 ? Math.min(24, Number(cms.pageSize)) : 6;

  // 1. Fetch Categories for filter dropdown
  const categories = await prisma.category.findMany({
    orderBy: { order: 'asc' },
  });

  // 2. Build where filter
  const where: any = {
    isPublished: true,
    deletedAt: null,
  };

  if (query) {
    where.OR = [
      { title: { contains: query } },
      { description: { contains: query } },
    ];
  }

  if (selectedCategory) {
    where.category = {
      slug: selectedCategory,
    };
  }

  if (selectedValidity) {
    where.validityType = selectedValidity;
  }

  if (selectedPrice) {
    if (selectedPrice === 'under_5k') {
      where.basePrice = { lte: 5000 };
    } else if (selectedPrice === '5k_to_10k') {
      where.basePrice = { gte: 5000, lte: 10000 };
    } else if (selectedPrice === 'above_10k') {
      where.basePrice = { gte: 10000 };
    }
  }

  // 3. Query with Pagination (PRD §5: Pagination only, NO Sort By, NO Infinite Scroll)
  const totalCourses = await prisma.course.count({ where });
  const totalPages = Math.ceil(totalCourses / pageSize) || 1;

  const courses = await prisma.course.findMany({
    where,
    include: { category: true },
    skip: (currentPage - 1) * pageSize,
    take: pageSize,
    orderBy: { createdAt: 'desc' },
  });

  const hasActiveFilters = Boolean(query || selectedCategory || selectedPrice || selectedValidity);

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
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900 text-left">
      <GlobalNavbar />

      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 w-full">
        {/* Header Breadcrumb & Title */}
        <div className="mb-8 space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3 py-1 rounded-full">
            {cms.subtitle}
          </span>
          <h1 className="text-3xl sm:text-4xl font-black text-navy-900 tracking-tight">
            {cms.heading}
          </h1>
          <p className="text-sm text-gray-600 max-w-2xl">
            {cms.description}
          </p>
        </div>

        {/* Filter Bar & Search (PRD §5: search, category, price range, type filters, Clear Filters; no Sort By) */}
        {cms.showFilters !== false ? (
        <div className="bg-white p-6 rounded-2xl border border-navy-100 shadow-xs mb-10 space-y-4">
          <form method="GET" action="/courses" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 items-center">
            {/* Search Input */}
            <div className="relative lg:col-span-2">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                name="q"
                defaultValue={query}
                placeholder="Search course title or topic..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm text-navy-900 focus:outline-none focus:border-navy-900 bg-cream-50/40"
              />
            </div>

            {/* Category Filter */}
            <div>
              <select
                name="category"
                defaultValue={selectedCategory}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-navy-900 bg-cream-50/40 focus:outline-none focus:border-navy-900"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Price Range Filter */}
            <div>
              <select
                name="price"
                defaultValue={selectedPrice}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-navy-900 bg-cream-50/40 focus:outline-none focus:border-navy-900"
              >
                <option value="">All Prices</option>
                <option value="under_5k">Under ₹5,000</option>
                <option value="5k_to_10k">₹5,000 – ₹10,000</option>
                <option value="above_10k">Above ₹10,000</option>
              </select>
            </div>

            {/* Validity Type Filter */}
            <div>
              <select
                name="validity"
                defaultValue={selectedValidity}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-navy-900 bg-cream-50/40 focus:outline-none focus:border-navy-900"
              >
                <option value="">Any Validity</option>
                <option value="DAYS_30">30 Days</option>
                <option value="MONTHS_3">3 Months</option>
                <option value="MONTHS_6">6 Months</option>
                <option value="YEAR_1">1 Year</option>
                <option value="LIFETIME">Lifetime</option>
              </select>
            </div>

            {/* Action Buttons */}
            <div className="sm:col-span-2 lg:col-span-5 flex items-center justify-between pt-2">
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold transition-colors"
                >
                  Apply Filters
                </button>
                {hasActiveFilters && (
                  <Link
                    href="/courses"
                    className="flex items-center gap-1 px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear Filters</span>
                  </Link>
                )}
              </div>
              <span className="text-xs text-gray-500 font-medium">
                Found {totalCourses} course{totalCourses === 1 ? '' : 's'}
              </span>
            </div>
          </form>
        </div>
        ) : null}

        {/* Course Cards Grid */}
        {courses.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-3xl border border-navy-100 p-8 space-y-4">
            <p className="text-base font-bold text-navy-900">No courses match your filter criteria.</p>
            <p className="text-xs text-gray-500">Try adjusting your keyword or clearing the applied category and price filters.</p>
            <Link
              href="/courses"
              className="inline-block px-5 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold"
            >
              Reset All Filters
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {courses.map((course) => {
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
                  className="flex flex-col bg-white rounded-2xl border border-navy-100 hover:border-gold-300 shadow-xs hover:shadow-xl transition-all duration-300 overflow-hidden group"
                >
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

                      <h2 className="text-xl font-bold text-navy-900 group-hover:text-burgundy-800 transition-colors leading-snug">
                        {course.title}
                      </h2>

                      <p className="text-xs text-gray-600 line-clamp-3 leading-relaxed">
                        {course.description}
                      </p>
                    </div>

                    {outcomes.length > 0 && (
                      <div className="mt-5 pt-4 border-t border-gray-100 space-y-1.5">
                        <p className="text-[11px] font-bold text-navy-900 uppercase tracking-wider">
                          Key Curriculum Highlights:
                        </p>
                        {outcomes.slice(0, 2).map((item, idx) => (
                          <div key={idx} className="flex items-start gap-1.5 text-xs text-gray-700">
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span className="line-clamp-1">{item}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="px-6 py-4 bg-cream-50/60 border-t border-navy-100 flex items-center justify-between">
                    <div>
                      {course.discountedPrice ? (
                        <div className="flex items-baseline gap-2">
                          <span className="text-lg font-black text-navy-900">
                            ₹{Number(course.discountedPrice).toLocaleString('en-IN')}
                          </span>
                          <span className="text-xs text-gray-400 line-through">
                            ₹{Number(course.basePrice).toLocaleString('en-IN')}
                          </span>
                        </div>
                      ) : (
                        <span className="text-lg font-black text-navy-900">
                          ₹{Number(course.basePrice).toLocaleString('en-IN')}
                        </span>
                      )}
                      <span className="text-[10px] text-gray-500 block font-medium">
                        Excl. GST (Verified at billing)
                      </span>
                    </div>

                    <Link
                      href={`/courses/${course.slug}`}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-navy-900 hover:bg-burgundy-800 text-white text-xs font-bold transition-colors shadow-xs"
                    >
                      <span>View Course</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Bar (PRD §5: Pagination only, NO Sort By, NO Infinite Scroll) */}
        {totalPages > 1 && (
          <div className="mt-12 pt-8 border-t border-navy-100 flex items-center justify-center gap-2">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
              const isCurrent = p === currentPage;
              const newParams = new URLSearchParams({
                ...(query ? { q: query } : {}),
                ...(selectedCategory ? { category: selectedCategory } : {}),
                ...(selectedPrice ? { price: selectedPrice } : {}),
                ...(selectedValidity ? { validity: selectedValidity } : {}),
                page: p.toString(),
              });

              return (
                <Link
                  key={p}
                  href={`/courses?${newParams.toString()}`}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold transition-colors ${
                    isCurrent
                      ? 'bg-navy-900 text-white shadow-xs'
                      : 'bg-white border border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {p}
                </Link>
              );
            })}
          </div>
        )}
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
