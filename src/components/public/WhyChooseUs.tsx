import React from 'react';
import {
  Users,
  GraduationCap,
  BadgeIndianRupee,
  Headphones,
  Laptop,
  Briefcase
} from 'lucide-react';

export default function WhyChooseUs() {
  // The 6 Approved Pillars per PRD §5 (Substantiated Claims)
  const pillars = [
    {
      title: 'Expert Faculty',
      description: 'Mentorship led by senior educators from premier engineering and medical institutions with 8–15+ years of classroom coaching mastery in Lucknow.',
      icon: Users,
    },
    {
      title: 'Quality Education',
      description: 'Rigorous curriculum combining NCERT line-by-line concept clarity with practical software architectures and up-to-date competitive test series.',
      icon: GraduationCap,
    },
    {
      title: 'Affordable Courses',
      description: 'Transparent tuition pricing with no hidden registration costs, supported by single-use coupons, referral rewards, and compliant GST invoices.',
      icon: BadgeIndianRupee,
    },
    {
      title: 'Student Support',
      description: 'Dedicated academic doubt tickets resolved directly by assigned batch instructors, paired with real-time WhatsApp student communication.',
      icon: Headphones,
    },
    {
      title: 'Learn Anytime',
      description: 'Structured high-yield recorded LMS lectures with resume-position tracking, speed controls (0.5x–2x), and view-only study notes.',
      icon: Laptop,
    },
    {
      title: 'Career Focused',
      description: 'Production-ready technical projects, modern design systems, and competitive exam strategies directly mapped to academic and professional success.',
      icon: Briefcase,
    },
  ];

  return (
    <section className="py-24 bg-white border-b border-navy-100/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-16 space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3.5 py-1.5 rounded-full">
            Our Academic Pillars
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-navy-900 tracking-tight">
            Why Choose M KAI² TECH ACADEMY
          </h2>
          <p className="text-base text-gray-600 leading-relaxed">
            Our established Lucknow institute combines personal classroom dedication with the reach and flexibility of digital learning.
          </p>
        </div>

        {/* 6 Substantiated Pillars Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {pillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="bg-cream-50/50 p-8 rounded-2xl border border-navy-100/80 hover:border-gold-300 hover:bg-cream-50 hover:shadow-lg transition-all duration-300 text-left space-y-4 group"
              >
                <div className="w-14 h-14 rounded-2xl bg-navy-900 group-hover:bg-burgundy-800 flex items-center justify-center text-gold-400 group-hover:text-white transition-colors shadow-sm">
                  <Icon className="w-7 h-7" />
                </div>

                <h3 className="text-xl font-bold text-navy-900 group-hover:text-burgundy-900 transition-colors">
                  {pillar.title}
                </h3>

                <p className="text-sm text-gray-600 leading-relaxed">
                  {pillar.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
