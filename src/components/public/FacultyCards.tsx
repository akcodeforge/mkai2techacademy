import React from 'react';
import { Award, Briefcase, Tag, GraduationCap } from 'lucide-react';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';

export interface FacultyItem {
  id: string;
  name: string;
  qualifications: string;
  experienceYears: number;
  expertiseTags: string[] | string;
  photoUrl: string | null;
  order: number;
  isActive: boolean;
}

interface FacultyCardsProps {
  faculty: FacultyItem[];
  title?: string;
  subtitle?: string;
  isUnavailable?: boolean;
}

export default async function FacultyCards({
  faculty,
  title = 'Meet Our Distinguished Faculty',
  subtitle = 'Learn from veteran educators and industry practitioners with proven classroom and competitive exam success in Lucknow.',
  isUnavailable = false,
}: FacultyCardsProps) {
  const cms = await getPublishedSiteSection('home_faculty', {
    subtitle: 'Subject Matter Experts',
    heading: title,
    description: subtitle,
    displayLimit: 8,
    isVisible: true,
  });

  if (cms.isVisible === false) return null;

  const limit = Number(cms.displayLimit) > 0 ? Math.min(24, Number(cms.displayLimit)) : 8;
  const activeFaculty = faculty.filter((f) => f.isActive).slice(0, limit);
  return (
    <section className="py-20 bg-cream-50/60 border-b border-navy-100/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-14 space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-navy-800 bg-navy-100/70 px-3.5 py-1 rounded-full">
            {cms.subtitle}
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-navy-900 tracking-tight">
            {cms.heading}
          </h2>
          <p className="text-base text-gray-600">
            {cms.description}
          </p>
        </div>

        {/* Faculty Cards Grid (PRD §5: cards only, no profile pages) */}
        {activeFaculty.length === 0 ? (
          <div className="p-8 rounded-2xl border border-navy-100 bg-white text-center space-y-2 max-w-2xl mx-auto">
            <p className="text-sm font-bold text-navy-900">
              {isUnavailable
                ? 'Faculty Directory Temporarily Unavailable'
                : 'Faculty Profiles in Curation'}
            </p>
            <p className="text-xs text-gray-600 leading-relaxed">
              {isUnavailable
                ? 'We are temporarily unable to retrieve faculty records. Please refresh shortly.'
                : 'Verified faculty profiles will appear here once active.'}
            </p>
          </div>
        ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {activeFaculty.map((member) => {
            let tags: string[] = [];
            try {
              tags = Array.isArray(member.expertiseTags)
                ? member.expertiseTags
                : JSON.parse(member.expertiseTags || '[]');
            } catch {
              tags = [];
            }

            // Initials fallback
            const initials = member.name
              .split(' ')
              .map((n) => n[0])
              .join('')
              .slice(0, 2)
              .toUpperCase();

            return (
              <div
                key={member.id}
                className="bg-white rounded-2xl border border-navy-100 hover:border-gold-300 p-6 shadow-xs hover:shadow-lg transition-all duration-300 flex flex-col justify-between text-left group"
              >
                <div className="space-y-4">
                  {/* Photo or Initials */}
                  <div className="relative w-20 h-20 rounded-2xl overflow-hidden bg-navy-100 flex items-center justify-center border-2 border-navy-200">
                    {member.photoUrl ? (
                      <img
                        src={member.photoUrl}
                        alt={member.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <span className="text-xl font-black text-navy-800">
                        {initials}
                      </span>
                    )}
                  </div>

                  <div>
                    <h3 className="text-lg font-bold text-navy-900 leading-snug">
                      {member.name}
                    </h3>
                    <p className="text-xs font-medium text-burgundy-800 mt-1 line-clamp-2">
                      {member.qualifications}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-burgundy-800 font-semibold pt-1">
                    <GraduationCap className="w-3.5 h-3.5 text-burgundy-700" />
                    <span>Faculty Mentor</span>
                  </div>

                  {/* Expertise Tags */}
                  {tags.length > 0 && (
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      {tags.map((tag, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-cream-100 text-navy-800 border border-navy-100"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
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
