import React from 'react';
import { prisma } from '@/lib/prisma';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import { getSessionUser } from '@/lib/auth/session';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import { GraduationCap, Award, Briefcase, BookOpen } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function FacultyPage() {
  const user = await getSessionUser();
  const cms = await getPublishedSiteSection('faculty_page', {
    subtitle: 'Expert Academic Mentors',
    heading: 'Our Distinguished Faculty',
    description:
      'Meet the experienced educators, engineers, and researchers dedicated to your academic and professional growth at M KAI² TECH ACADEMY.',
    displayLimit: 50,
  });
  const limit = Number(cms.displayLimit) > 0 ? Math.min(100, Number(cms.displayLimit)) : 50;
  const facultyMembers = await prisma.faculty.findMany({
    where: { isActive: true },
    orderBy: { order: 'asc' },
    take: limit,
  });

  return (
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900 text-left">
      <GlobalNavbar user={user} />

      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 w-full">
        {/* Header Breadcrumb & Title */}
        <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3.5 py-1.5 rounded-full">
            {cms.subtitle}
          </span>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-navy-900 tracking-tight">
            {cms.heading}
          </h1>
          <p className="text-base text-gray-600 leading-relaxed">
            {cms.description}
          </p>
        </div>

        {/* Faculty Cards Grid (PRD §5: Cards only, NO profile pages) */}
        {facultyMembers.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-3xl border border-navy-100 p-8 space-y-3">
            <GraduationCap className="w-12 h-12 text-navy-400 mx-auto" />
            <p className="text-base font-bold text-navy-900">Faculty directory is being updated.</p>
            <p className="text-xs text-gray-500">Please check back shortly or contact our counseling desk.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {facultyMembers.map((faculty) => {
              let tags: string[] = [];
              try {
                tags = Array.isArray(faculty.expertiseTags)
                  ? faculty.expertiseTags
                  : JSON.parse(faculty.expertiseTags || '[]');
              } catch {
                tags = [];
              }

              return (
                <div
                  key={faculty.id}
                  className="bg-white rounded-3xl border border-navy-100/80 shadow-xs hover:shadow-xl transition-all duration-300 overflow-hidden flex flex-col group"
                >
                  {/* Photo or Initials */}
                  <div className="relative aspect-square w-full bg-navy-100 overflow-hidden">
                    {faculty.photoUrl ? (
                      <img
                        src={faculty.photoUrl}
                        alt={faculty.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-navy-900 text-gold-400 text-4xl font-extrabold">
                        {faculty.name.charAt(0)}
                      </div>
                    )}
                    <div className="absolute top-3 right-3 bg-navy-900/80 backdrop-blur-xs text-gold-400 text-[11px] font-bold px-2.5 py-1 rounded-full border border-gold-400/20">
                      Faculty Mentor
                    </div>
                  </div>

                  {/* Faculty Details */}
                  <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                    <div>
                      <h2 className="text-lg font-bold text-navy-900 group-hover:text-burgundy-800 transition-colors">
                        {faculty.name}
                      </h2>
                      <div className="flex items-center gap-1.5 text-xs text-burgundy-700 font-semibold mt-1">
                        <Award className="w-3.5 h-3.5 shrink-0" />
                        <span>{faculty.qualifications}</span>
                      </div>
                    </div>

                    {/* Expertise Tags */}
                    {tags.length > 0 && (
                      <div className="pt-3 border-t border-gray-100">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-2">
                          Domain Specialization:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {tags.map((tag, tIdx) => (
                            <span
                              key={tIdx}
                              className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-navy-50 text-navy-800 border border-navy-100"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Authentic Teaching Philosophy Section */}
        <div className="mt-20 bg-white rounded-3xl border border-navy-100 p-8 sm:p-12 shadow-xs">
          <div className="max-w-3xl mx-auto text-center space-y-4">
            <span className="text-xs font-bold uppercase tracking-wider text-gold-600 bg-gold-50 px-3 py-1 rounded-full">
              Teaching Philosophy
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-navy-900">
              Direct Mentor Accountability
            </h2>
            <p className="text-sm text-gray-600 leading-relaxed">
              Every course and batch at M KAI² TECH ACADEMY is designed and delivered by subject-matter specialists with proven teaching records. We do not use third-party scraped videos or unqualified substitutes. Our faculty actively review student query tickets and update study materials to ensure conceptual mastery.
            </p>
          </div>
        </div>
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
