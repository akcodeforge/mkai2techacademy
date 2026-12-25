import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import { getSessionUser } from '@/lib/auth/session';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import {
  Calendar,
  GraduationCap,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Layers,
  HelpCircle,
  ArrowRight,
  BookOpen,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

interface BatchDetailProps {
  params: {
    slug: string;
  };
}

export default async function BatchDetailPage({ params }: BatchDetailProps) {
  const cms = await getPublishedSiteSection('batch_detail_page', {
    overviewHeading: 'Batch Overview',
    subjectsHeading: 'Subjects & Syllabus',
    facultyHeading: 'Assigned Faculty',
    ctaLabel: 'Enroll Now',
  });
  const user = await getSessionUser();
  const batch = await prisma.batch.findFirst({
    where: { OR: [{ slug: params.slug }, { id: params.slug }] },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      targetExam: true,
      validityType: true,
      startDate: true,
      endDate: true,
      basePrice: true,
      discountedPrice: true,
      isPublished: true,
      category: {
        select: {
          name: true,
        },
      },
      adminAssignments: {
        select: {
          id: true,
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
                  lectures: {
                    where: { isPublished: true },
                    orderBy: { order: 'asc' },
                    select: {
                      id: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!batch || !batch.isPublished) {
    notFound();
  }

  // Fetch Batch-specific FAQs or general Batch FAQs
  const faqs = await prisma.fAQ.findMany({
    where: {
      OR: [
        { batchId: batch.id },
        { category: 'Batches' },
      ],
    },
    orderBy: { order: 'asc' },
  });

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

  const basePriceNum = Number(batch.basePrice);
  const discountedPriceNum = batch.discountedPrice ? Number(batch.discountedPrice) : null;
  const finalPrice = discountedPriceNum || basePriceNum;
  const savings = discountedPriceNum && discountedPriceNum < basePriceNum
    ? basePriceNum - discountedPriceNum
    : 0;

  return (
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900 text-left">
      <GlobalNavbar user={user} />

      <main className="flex-1">
        {/* Hero Section */}
        <div className="bg-navy-900 text-white py-14 border-b border-navy-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-12 items-start">
              <div className="lg:col-span-2 space-y-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-gold-400 text-navy-900">
                    {batch.category.name}
                  </span>
                  {batch.targetExam && (
                    <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-navy-800 text-gold-300 border border-gold-400/30">
                      Target Exam: {batch.targetExam}
                    </span>
                  )}
                  <span className="text-xs text-gray-300 flex items-center gap-1.5 ml-2">
                    <Clock className="w-3.5 h-3.5 text-gold-400" />
                    <span>{formatValidity(batch.validityType)}</span>
                  </span>
                </div>

                <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-cream-50 leading-tight">
                  {batch.name}
                </h1>

                <p className="text-base text-gray-300 leading-relaxed max-w-3xl">
                  {batch.description}
                </p>

                {/* Key Batch Highlights */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-navy-800">
                  <div className="bg-navy-800/60 p-4 rounded-xl border border-navy-700/50">
                    <span className="text-[11px] uppercase tracking-wider text-gray-400 block font-bold">
                      Batch Start Date
                    </span>
                    <span className="text-sm font-bold text-cream-50 mt-1 block">
                      {formatDate(batch.startDate)}
                    </span>
                  </div>
                  <div className="bg-navy-800/60 p-4 rounded-xl border border-navy-700/50">
                    <span className="text-[11px] uppercase tracking-wider text-gray-400 block font-bold">
                      Curriculum Completion
                    </span>
                    <span className="text-sm font-bold text-cream-50 mt-1 block">
                      {formatDate(batch.endDate)}
                    </span>
                  </div>
                  <div className="bg-navy-800/60 p-4 rounded-xl border border-navy-700/50">
                    <span className="text-[11px] uppercase tracking-wider text-gray-400 block font-bold">
                      Course Validity
                    </span>
                    <span className="text-sm font-bold text-cream-50 mt-1 block">
                      {formatValidity(batch.validityType)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Enrollment Pricing Card */}
              <div className="bg-white rounded-3xl p-8 border border-gold-200/80 shadow-2xl text-navy-900 sticky top-28">
                <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3 py-1 rounded-full">
                  Admission Window Open
                </span>

                <div className="mt-4 mb-6">
                  <span className="text-xs text-gray-500 font-medium block">Complete Batch Fee</span>
                  <div className="flex items-baseline gap-3 mt-1">
                    <span className="text-4xl font-black text-navy-900">
                      ₹{finalPrice.toLocaleString('en-IN')}
                    </span>
                    {savings > 0 && (
                      <span className="text-sm text-gray-400 line-through">
                        ₹{basePriceNum.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                  {savings > 0 && (
                    <span className="inline-block mt-2 text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200">
                      You save ₹{savings.toLocaleString('en-IN')} (Early Bird Discount)
                    </span>
                  )}
                  <p className="text-[11px] text-gray-500 mt-2 leading-relaxed">
                    * Tuition fee shown. Applicable statutory taxes, if confirmed by academy accountant, will be itemized on official invoice.
                  </p>
                </div>

                <div className="space-y-3 mb-6 border-t border-gray-100 pt-5">
                  <div className="flex items-center gap-2.5 text-xs text-gray-700">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>14-Day Refund Evaluation Policy (<span className="font-semibold">&lt;20% watch</span>)</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs text-gray-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Recorded Video Lectures & View-Only Notes</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs text-gray-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Single-Device Secure LMS Playback</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs text-gray-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Batch Announcements & Academic Support</span>
                  </div>
                </div>

                <Link
                  href={`/checkout/batch/${batch.slug}`}
                  className="w-full flex items-center justify-center gap-2 py-4 px-6 rounded-xl bg-navy-900 hover:bg-burgundy-800 text-white text-sm font-bold transition-all shadow-lg hover:shadow-xl"
                >
                  <span>{cms.ctaLabel || 'Enrol Now in Batch'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <p className="text-[11px] text-center text-gray-400 mt-3 font-medium">
                  Access Activated Upon Manual UPI Verification
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
            <div className="lg:col-span-2 space-y-12">
              {/* Assigned Faculty Section */}
              {batch.adminAssignments.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-center gap-2">
                    <GraduationCap className="w-5 h-5 text-burgundy-700" />
                    <h2 className="text-2xl font-bold text-navy-900">
                      {cms.facultyHeading || 'Assigned Mentor Faculty'}
                    </h2>
                  </div>
                  <p className="text-xs text-gray-600">
                    This batch is curated and mentored by our senior academy educators:
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    {batch.adminAssignments.map((a) => {
                      const profile = a.adminProfile;
                      const teacher = profile.user;
                      return (
                        <div
                          key={a.id}
                          className="bg-white p-5 rounded-2xl border border-navy-100 shadow-xs flex items-center gap-4"
                        >
                          <div className="w-12 h-12 rounded-xl bg-navy-100 text-navy-900 flex items-center justify-center font-bold text-lg shrink-0">
                            {teacher.name.charAt(0)}
                          </div>
                          <div>
                            <h3 className="text-sm font-bold text-navy-900">{teacher.name}</h3>
                            <p className="text-xs text-burgundy-700 font-semibold">{profile.designation || 'Academic Faculty'}</p>
                            <p className="text-[11px] text-gray-500">M KAI² Academic Mentor</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Syllabus Structure & Topics */}
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-navy-900" />
                  <h2 className="text-2xl font-bold text-navy-900">
                    {cms.subjectsHeading || 'Batch Curriculum & Syllabus'}
                  </h2>
                </div>
                <p className="text-xs text-gray-600">
                  Detailed module outline covering core subject competencies for this batch:
                </p>

                {batch.subjects.length === 0 ? (
                  <div className="p-6 bg-white rounded-2xl border border-navy-100 text-xs text-gray-500">
                    Comprehensive syllabus modules are updated periodically by assigned batch instructors.
                  </div>
                ) : (
                  <div className="space-y-4 pt-2">
                    {batch.subjects.map((sub, sIdx) => (
                      <div
                        key={sub.id}
                        className="bg-white rounded-2xl border border-navy-100 overflow-hidden shadow-xs"
                      >
                        <div className="p-4 bg-navy-50/60 border-b border-navy-100 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <span className="w-7 h-7 rounded-lg bg-navy-900 text-gold-400 font-bold text-xs flex items-center justify-center">
                              {sIdx + 1}
                            </span>
                            <span className="text-sm font-bold text-navy-900">{sub.title}</span>
                          </div>
                          <span className="text-xs text-gray-500 font-medium">
                            {sub.chapters.length} Chapter{sub.chapters.length === 1 ? '' : 's'}
                          </span>
                        </div>

                        <div className="p-4 divide-y divide-gray-100">
                          {sub.chapters.map((chap, cIdx) => {
                            const lectureCount = chap.topics.reduce((acc, t) => acc + t.lectures.length, 0);
                            return (
                              <div key={chap.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between text-xs">
                                <span className="font-medium text-gray-800">
                                  {sIdx + 1}.{cIdx + 1} {chap.title}
                                </span>
                                <span className="text-gray-400 text-[11px]">
                                  {chap.topics.length} Topic{chap.topics.length === 1 ? '' : 's'} • {lectureCount} Lecture{lectureCount === 1 ? '' : 's'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* FAQs Section */}
              {faqs.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-center gap-2">
                    <HelpCircle className="w-5 h-5 text-gold-600" />
                    <h2 className="text-2xl font-bold text-navy-900">
                      Frequently Asked Questions
                    </h2>
                  </div>
                  <div className="space-y-3 pt-2">
                    {faqs.map((faq) => (
                      <div
                        key={faq.id}
                        className="bg-white p-5 rounded-2xl border border-navy-100 shadow-xs space-y-2"
                      >
                        <h3 className="text-sm font-bold text-navy-900">{faq.question}</h3>
                        <p className="text-xs text-gray-600 leading-relaxed">{faq.answer}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            {/* Sidebar / Additional Info */}
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-2xl border border-navy-100 shadow-xs space-y-4">
                <h3 className="text-base font-bold text-navy-900">{cms.overviewHeading || 'Why Enrol at M KAI² TECH ACADEMY?'}</h3>
                <ul className="space-y-3 text-xs text-gray-600 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Authentic offline institute backing with Lucknow classroom heritage since 2024.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>No fake statistics or inflated claims — 100% genuine faculty and syllabus delivery.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>Dedicated ticket desk support directly with batch faculty and institute administrators.</span>
                  </li>
                </ul>
              </div>

              <div className="bg-gold-50/60 p-6 rounded-2xl border border-gold-200 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-gold-900">Need Guidance Choosing a Batch?</h3>
                <p className="text-xs text-gold-800 leading-relaxed">
                  Chat with our academic counselor on WhatsApp to understand syllabus alignment and batch timings.
                </p>
                <a
                  href="https://wa.me/919876543210?text=Hello%20M%20KAI2%20TECH%20ACADEMY,%20I%20need%20counseling%20regarding%20batch%20admissions."
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block px-4 py-2 bg-navy-900 text-white rounded-xl text-xs font-bold hover:bg-navy-800 transition-colors"
                >
                  Chat with Academic Counselor
                </a>
              </div>
            </div>
          </div>
        </div>
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
