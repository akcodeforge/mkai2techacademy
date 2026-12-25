import React from 'react';
import Link from 'next/link';
import { prisma } from '@/lib/prisma';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import { getSessionUser } from '@/lib/auth/session';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import { Search, Filter, X, Calendar, ArrowRight, CheckCircle2, GraduationCap } from 'lucide-react';

export const dynamic = 'force-dynamic';

interface BatchesPageProps {
  searchParams: {
    q?: string;
    category?: string;
    exam?: string;
    price?: string;
    page?: string;
  };
}

export default async function BatchesPage({ searchParams }: BatchesPageProps) {
  const user = await getSessionUser();
  const query = searchParams.q || '';
  const selectedCategory = searchParams.category || '';
  const selectedExam = searchParams.exam || '';
  const selectedPrice = searchParams.price || '';
  const currentPage = parseInt(searchParams.page || '1', 10);
  const cms = await getPublishedSiteSection('batches_page', {
    subtitle: 'Cohort & Live Programs',
    heading: 'Explore All Batches',
    description: 'Join structured live and recorded cohorts led by experienced faculty.',
    pageSize: 6,
    showFilters: true,
  });
  const pageSize = Number(cms.pageSize) > 0 ? Math.min(24, Number(cms.pageSize)) : 6;

  // 1. Fetch Categories for filter dropdown
  const categories = await prisma.category.findMany({
    orderBy: { order: 'asc' },
  });

  // 2. Fetch distinct target exams
  const allBatches = await prisma.batch.findMany({
    where: { isPublished: true },
    select: { targetExam: true },
  });
  const exams = Array.from(new Set(allBatches.map((b) => b.targetExam).filter(Boolean))) as string[];

  // 3. Build where filter
  const where: any = {
    isPublished: true,
  };

  if (query) {
    where.OR = [
      { name: { contains: query } },
      { description: { contains: query } },
      { targetExam: { contains: query } },
    ];
  }

  if (selectedCategory) {
    where.category = {
      slug: selectedCategory,
    };
  }

  if (selectedExam) {
    where.targetExam = selectedExam;
  }

  if (selectedPrice) {
    if (selectedPrice === 'under_10k') {
      where.basePrice = { lte: 10000 };
    } else if (selectedPrice === '10k_to_20k') {
      where.basePrice = { gte: 10000, lte: 20000 };
    } else if (selectedPrice === 'above_20k') {
      where.basePrice = { gte: 20000 };
    }
  }

  // 4. Query with Pagination (PRD §5: Pagination only, NO Sort By, NO Infinite Scroll)
  const totalBatches = await prisma.batch.count({ where });
  const totalPages = Math.ceil(totalBatches / pageSize) || 1;

  const batches = await prisma.batch.findMany({
    where,
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      targetExam: true,
      startDate: true,
      endDate: true,
      basePrice: true,
      discountedPrice: true,
      category: {
        select: {
          name: true,
        },
      },
      adminAssignments: {
        select: {
          adminProfile: {
            select: {
              designation: true,
              user: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      },
    },
    skip: (currentPage - 1) * pageSize,
    take: pageSize,
    orderBy: { createdAt: 'desc' },
  });

  const hasActiveFilters = Boolean(query || selectedCategory || selectedExam || selectedPrice);

  const formatDate = (date: Date | null) => {
    if (!date) return 'Flexible Enrollment';
    return new Date(date).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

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
      <GlobalNavbar user={user} />

      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 w-full">
        {/* Header Breadcrumb & Title */}
        <div className="mb-8 space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3 py-1 rounded-full">
            {cms.subtitle}
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-navy-900 tracking-tight">
            {cms.heading}
          </h1>
          <p className="text-sm text-gray-600 max-w-2xl">
            {cms.description}
          </p>
        </div>

        {/* Filter Bar (PRD §5: Search, Category, Target Exam, Price, Clear Filters) */}
        <div className="bg-white p-5 rounded-2xl border border-navy-100 shadow-xs mb-10">
          <form method="GET" action="/batches" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {/* Search Input */}
            <div className="relative lg:col-span-2">
              <label htmlFor="search-input" className="sr-only">Search batches</label>
              <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="search-input"
                type="text"
                name="q"
                defaultValue={query}
                placeholder="Search batch name or syllabus..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm text-navy-900 placeholder:text-gray-400 focus:outline-none focus:border-navy-900"
              />
            </div>

            {/* Category Dropdown */}
            <div>
              <label htmlFor="category-select" className="sr-only">Category</label>
              <select
                id="category-select"
                name="category"
                defaultValue={selectedCategory}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-navy-900 bg-cream-50/40 focus:outline-none focus:border-navy-900"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Target Exam Dropdown */}
            <div>
              <label htmlFor="exam-select" className="sr-only">Target Exam</label>
              <select
                id="exam-select"
                name="exam"
                defaultValue={selectedExam}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-navy-900 bg-cream-50/40 focus:outline-none focus:border-navy-900"
              >
                <option value="">All Target Exams</option>
                {exams.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </div>

            {/* Price Filter Dropdown */}
            <div>
              <label htmlFor="price-select" className="sr-only">Fee Range</label>
              <select
                id="price-select"
                name="price"
                defaultValue={selectedPrice}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm text-navy-900 bg-cream-50/40 focus:outline-none focus:border-navy-900"
              >
                <option value="">Any Fee Range</option>
                <option value="under_10k">Under ₹10,000</option>
                <option value="10k_to_20k">₹10,000 – ₹20,000</option>
                <option value="above_20k">Above ₹20,000</option>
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
                    href="/batches"
                    className="flex items-center gap-1 px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear Filters</span>
                  </Link>
                )}
              </div>
              <span className="text-xs text-gray-500 font-medium">
                Found {totalBatches} batch{totalBatches === 1 ? '' : 'es'}
              </span>
            </div>
          </form>
        </div>

        {/* Batch Cards Grid */}
        {batches.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-3xl border border-navy-100 p-8 space-y-4">
            <p className="text-base font-bold text-navy-900">No batches match your filter criteria.</p>
            <p className="text-xs text-gray-500">Try adjusting your keyword or clearing the applied category and exam filters.</p>
            <Link
              href="/batches"
              className="inline-block px-5 py-2.5 rounded-xl bg-navy-900 text-white text-xs font-bold"
            >
              Reset All Filters
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {batches.map((batch) => {
              const teachers = batch.adminAssignments.map(
                (a) => a.adminProfile.user.name
              );

              return (
                <div
                  key={batch.id}
                  className="flex flex-col bg-white rounded-2xl border border-navy-100 hover:border-gold-300 shadow-xs hover:shadow-xl transition-all duration-300 overflow-hidden group"
                >
                  <div className="p-6 flex-1 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-navy-100/70 text-navy-800">
                          {batch.category.name}
                        </span>
                        {batch.targetExam && (
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-gold-50 text-gold-800 border border-gold-200">
                            {batch.targetExam}
                          </span>
                        )}
                      </div>

                      <h2 className="text-xl font-bold text-navy-900 group-hover:text-burgundy-800 transition-colors leading-snug">
                        {batch.name}
                      </h2>

                      <p className="text-xs text-gray-600 line-clamp-3 leading-relaxed">
                        {batch.description}
                      </p>
                    </div>

                    <div className="mt-5 pt-4 border-t border-gray-100 space-y-2">
                      <div className="flex items-center gap-2 text-xs text-gray-600">
                        <Calendar className="w-3.5 h-3.5 text-navy-700 shrink-0" />
                        <span>Term: {formatDate(batch.startDate)} – {formatDate(batch.endDate)}</span>
                      </div>

                      {teachers.length > 0 && (
                        <div className="flex items-center gap-2 text-xs text-gray-600">
                          <GraduationCap className="w-3.5 h-3.5 text-burgundy-700 shrink-0" />
                          <span>Faculty: {teachers.join(', ')}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer: Pricing & Details Link */}
                  <div className="px-6 py-4 bg-cream-50/50 border-t border-navy-50 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] text-gray-500 font-bold block uppercase tracking-wider">
                        Enrollment Fee
                      </span>
                      <div className="flex items-baseline gap-2">
                        <span className="text-xl font-black text-navy-900">
                          ₹{Number(batch.discountedPrice || batch.basePrice).toLocaleString('en-IN')}
                        </span>
                        {batch.discountedPrice && Number(batch.discountedPrice) < Number(batch.basePrice) && (
                          <span className="text-xs text-gray-400 line-through">
                            ₹{Number(batch.basePrice).toLocaleString('en-IN')}
                          </span>
                        )}
                      </div>
                    </div>

                    <Link
                      href={`/batches/${batch.slug}`}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 hover:bg-burgundy-800 text-white text-xs font-bold transition-all group-hover:shadow-md"
                    >
                      <span>View Details</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Numeric Pagination (PRD §5: Strict requirement, NO Infinite Scroll) */}
        {totalPages > 1 && (
          <div className="mt-12 flex items-center justify-center gap-2">
            {Array.from({ length: totalPages }).map((_, idx) => {
              const pageNum = idx + 1;
              const isCurrent = pageNum === currentPage;
              const params = new URLSearchParams();
              if (query) params.set('q', query);
              if (selectedCategory) params.set('category', selectedCategory);
              if (selectedExam) params.set('exam', selectedExam);
              if (selectedPrice) params.set('price', selectedPrice);
              params.set('page', pageNum.toString());

              return (
                <Link
                  key={pageNum}
                  href={`/batches?${params.toString()}`}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold transition-colors ${
                    isCurrent
                      ? 'bg-navy-900 text-white shadow-sm'
                      : 'bg-white border border-gray-200 text-navy-900 hover:bg-gray-50'
                  }`}
                >
                  {pageNum}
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
