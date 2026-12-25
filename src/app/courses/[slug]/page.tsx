import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import GeneralFaqs from '@/components/public/GeneralFaqs';
import {
  Clock,
  CheckCircle2,
  BookOpen,
  PlayCircle,
  FileText,
  Star,
  ShieldCheck,
  ArrowRight,
  Layers
} from 'lucide-react';

export const dynamic = 'force-dynamic';

interface CourseDetailPageProps {
  params: {
    slug: string;
  };
}

export default async function CourseDetailPage({ params }: CourseDetailPageProps) {
  const cms = await getPublishedSiteSection('course_detail_page', {
    overviewHeading: 'Course Overview',
    curriculumHeading: 'Course Curriculum',
    outcomesHeading: 'What You Will Learn',
    ctaLabel: 'Enroll Now',
  });
  const course = await prisma.course.findFirst({
    where: { OR: [{ slug: params.slug }, { id: params.slug }] },
    select: {
      id: true,
      title: true,
      slug: true,
      description: true,
      isPublished: true,
      deletedAt: true,
      basePrice: true,
      discountedPrice: true,
      validityType: true,
      learningOutcomes: true,
      category: {
        select: {
          name: true,
        },
      },
      subjects: {
        orderBy: { order: 'asc' },
        select: {
          id: true,
          title: true,
          chapters: {
            orderBy: { order: 'asc' },
            select: {
              id: true,
              title: true,
              topics: {
                orderBy: { order: 'asc' },
                select: {
                  id: true,
                  title: true,
                  lectures: {
                    where: { isPublished: true },
                    orderBy: { order: 'asc' },
                    select: {
                      id: true,
                      title: true,
                      durationSec: true,
                      isDemo: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      reviews: {
        where: { isPublished: true },
        take: 5,
        select: {
          id: true,
          rating: true,
          reviewText: true,
          user: {
            select: {
              name: true,
            },
          },
        },
      },
    },
  });

  if (!course || course.isPublished !== true || Boolean(course.deletedAt)) {
    notFound();
  }

  // Fetch general FAQs for course page per PRD §5 & §14
  const faqs = await prisma.fAQ.findMany({
    where: { batchId: null },
    take: 4,
    orderBy: { order: 'asc' },
    select: {
      id: true,
      category: true,
      question: true,
      answer: true,
      order: true,
      batchId: true,
    },
  });

  let outcomes: string[] = [];
  try {
    outcomes = Array.isArray(course.learningOutcomes)
      ? course.learningOutcomes
      : JSON.parse(course.learningOutcomes || '[]');
  } catch {
    outcomes = [];
  }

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

  // Find demo lectures if available
  const demoLectures: any[] = [];
  course.subjects.forEach(s => {
    s.chapters.forEach(c => {
      c.topics.forEach(t => {
        t.lectures.forEach(l => {
          if (l.isDemo) demoLectures.push(l);
        });
      });
    });
  });

  return (
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900 text-left">
      <GlobalNavbar />

      <main className="flex-1 w-full">
        {/* Course Header Banner */}
        <section className="bg-navy-900 text-white py-14 border-b border-navy-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-8 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-gold-400/20 text-gold-300 border border-gold-400/30">
                    {course.category.name}
                  </span>
                  <div className="flex items-center gap-1.5 text-xs text-gray-300 font-semibold bg-white/10 px-3 py-1 rounded-full">
                    <Clock className="w-3.5 h-3.5 text-gold-400" />
                    <span>{formatValidity(course.validityType)}</span>
                  </div>
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight">
                  {course.title}
                </h1>

                <p className="text-sm sm:text-base text-gray-300 max-w-3xl leading-relaxed">
                  {course.description}
                </p>

                <div className="pt-2 flex flex-wrap items-center gap-6 text-xs text-gray-300">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>GST Tax Invoiced</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>14-Day Refund Guarantee (PRD Rules)</span>
                  </div>
                </div>
              </div>

              {/* Pricing Card CTA Sidebar */}
              <div className="lg:col-span-4">
                <div className="bg-white text-navy-900 p-6 sm:p-8 rounded-3xl shadow-2xl border border-navy-100 space-y-5">
                  <div className="border-b border-gray-100 pb-4">
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                      Tuition Fee (Individual Course)
                    </p>
                    {course.discountedPrice ? (
                      <div className="flex items-baseline gap-2.5 mt-1">
                        <span className="text-3xl font-black text-navy-900">
                          ₹{Number(course.discountedPrice).toLocaleString('en-IN')}
                        </span>
                        <span className="text-sm text-gray-400 line-through">
                          ₹{Number(course.basePrice).toLocaleString('en-IN')}
                        </span>
                      </div>
                    ) : (
                      <span className="text-3xl font-black text-navy-900 mt-1 block">
                        ₹{Number(course.basePrice).toLocaleString('en-IN')}
                      </span>
                    )}
                    <p className="text-[11px] text-gray-500 mt-2 leading-relaxed">
                      * Tuition fee shown. Applicable statutory taxes, if confirmed by academy accountant, will be itemized on official invoice.
                    </p>
                  </div>

                  <div className="space-y-2.5 text-xs text-gray-700 font-medium">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Full curriculum high-yield recorded lectures</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Lecture-wise view-only study notes & PDFs</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>Academic ticket support with course mentors</span>
                    </div>
                  </div>

                  <Link
                    href={`/checkout/course/${course.slug}`}
                    className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-burgundy-800 hover:bg-burgundy-900 text-white font-black text-sm shadow-md transition-all"
                  >
                    <span>{cms.ctaLabel || 'Enroll Now (Self Purchase)'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <p className="text-[11px] text-center text-gray-500">
                    Buy only for self per PRD §4. Coupons & referral reward stackable at checkout.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Content Body Grid */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-8 space-y-12">
            {cms.overviewHeading ? (
              <p className="text-xs font-bold uppercase tracking-wider text-burgundy-700">
                {cms.overviewHeading}
              </p>
            ) : null}
            {/* Learning Outcomes */}
            {outcomes.length > 0 && (
              <section className="bg-white p-8 rounded-3xl border border-navy-100 shadow-xs space-y-4">
                <h2 className="text-xl font-bold text-navy-900">
                  {cms.outcomesHeading || 'What You Will Learn'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {outcomes.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-gray-700">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Demo Lectures Preview (PRD §5: Non-enrolled visitors see selected demos only) */}
            {demoLectures.length > 0 && (
              <section className="bg-navy-900 text-white p-8 rounded-3xl shadow-xl space-y-4">
                <div className="flex items-center gap-2">
                  <PlayCircle className="w-5 h-5 text-gold-400" />
                  <h2 className="text-xl font-bold text-white">
                    Free Demo Lectures Available
                  </h2>
                </div>
                <p className="text-xs text-gray-300">
                  Watch official demo lectures to experience the pedagogy and clarity of our faculty before enrolling.
                </p>
                <div className="space-y-3 pt-2">
                  {demoLectures.map((demo) => (
                    <div
                      key={demo.id}
                      className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white/10 border border-white/10"
                    >
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gold-400 bg-navy-950 px-2 py-0.5 rounded">
                          Demo Lecture
                        </span>
                        <h4 className="text-sm font-bold text-white">{demo.title}</h4>
                        <p className="text-xs text-gray-300">Duration: {Math.round(demo.durationSec / 60)} minutes</p>
                      </div>
                      <Link
                        href={`/lms/lecture/${demo.id}`}
                        className="px-4 py-2 rounded-xl bg-gold-500 hover:bg-gold-400 text-navy-900 font-bold text-xs"
                      >
                        Watch Free Demo
                      </Link>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Curriculum Structure (Hierarchy: Course -> Subject -> Chapter -> Topic -> Lecture) */}
            <section className="bg-white p-8 rounded-3xl border border-navy-100 shadow-xs space-y-6">
              <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-navy-800" />
                  <h2 className="text-xl font-bold text-navy-900">
                    {cms.curriculumHeading || 'Course Curriculum Hierarchy'}
                  </h2>
                </div>
                <span className="text-xs text-gray-500 font-medium">
                  {course.subjects.length} Subject Module{course.subjects.length === 1 ? '' : 's'}
                </span>
              </div>

              {course.subjects.length === 0 ? (
                <p className="text-xs text-gray-500">Detailed lecture breakdown being updated by faculty.</p>
              ) : (
                <div className="space-y-6">
                  {course.subjects.map((subject) => (
                    <div key={subject.id} className="border border-navy-100 rounded-2xl p-5 space-y-4 bg-cream-50/30">
                      <h3 className="text-base font-bold text-navy-900 flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-burgundy-800" />
                        <span>{subject.title}</span>
                      </h3>

                      <div className="space-y-3 pl-2 sm:pl-4">
                        {subject.chapters.map((chapter) => (
                          <div key={chapter.id} className="space-y-2">
                            <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                              Chapter: {chapter.title}
                            </h4>
                            <div className="space-y-1.5 pl-2">
                              {chapter.topics.map((topic) => (
                                <div key={topic.id} className="space-y-1 text-xs">
                                  <p className="font-semibold text-navy-900">• Topic: {topic.title}</p>
                                  <div className="pl-3 space-y-1">
                                    {topic.lectures.map((lecture) => (
                                      <div key={lecture.id} className="flex items-center justify-between text-[11px] text-gray-600">
                                        <div className="flex items-center gap-1.5">
                                          <PlayCircle className="w-3.5 h-3.5 text-navy-600" />
                                          <span>{lecture.title}</span>
                                          {lecture.isDemo && (
                                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-gold-100 text-gold-800">
                                              Demo
                                            </span>
                                          )}
                                        </div>
                                        <span>{Math.round(lecture.durationSec / 60)}m</span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Verified Reviews Section (PRD §5 & §14) */}
            <section className="bg-white p-8 rounded-3xl border border-navy-100 shadow-xs space-y-6">
              <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                <h2 className="text-xl font-bold text-navy-900">
                  Verified Purchaser Reviews
                </h2>
                <span className="text-xs text-gray-500 font-medium">
                  {course.reviews.length} Review{course.reviews.length === 1 ? '' : 's'}
                </span>
              </div>

              {course.reviews.length === 0 ? (
                <p className="text-xs text-gray-500">No student reviews published yet for this course.</p>
              ) : (
                <div className="space-y-4">
                  {course.reviews.map((review) => (
                    <div key={review.id} className="border-b border-gray-100 pb-4 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-navy-900">{review.user.name}</span>
                        <div className="flex items-center gap-0.5">
                          {[...Array(review.rating)].map((_, i) => (
                            <Star key={i} className="w-3 h-3 fill-gold-400 text-gold-400" />
                          ))}
                        </div>
                      </div>
                      <p className="text-xs text-gray-600 leading-relaxed">{review.reviewText}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Policies & Quick Guarantees */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-cream-50 p-6 rounded-3xl border border-navy-100 space-y-4 text-xs text-gray-700">
              <h3 className="text-sm font-bold text-navy-900 uppercase tracking-wider">
                14-Day Refund Evaluation Window
              </h3>
              <p className="leading-relaxed">
                Under M KAI² TECH ACADEMY's refund policy, students who have watched less than 20% of unique course lectures within 14 days of purchase are eligible for a refund review.
              </p>
              <Link href="/policies/refund-cancellation" className="text-burgundy-800 font-bold hover:underline block">
                Read Full Refund Policy →
              </Link>
            </div>
          </div>
        </div>

        {/* General FAQs near bottom per PRD §5 */}
        <GeneralFaqs faqs={faqs} />
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
