import React from 'react';
import Link from 'next/link';
import { MapPin, Phone, Mail, Clock } from 'lucide-react';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';

export default async function Footer() {
  const currentYear = new Date().getFullYear();
  const footerCms = await getPublishedSiteSection('footer', {
    academyName: 'M KAI² TECH ACADEMY',
    description: '“Give Us Chance To Improve Your Life”',
    subDescription:
      'Coaching institute in Lucknow, Uttar Pradesh. Web Development, Graphic Designing, JEE & NEET Preparation.',
    address: 'Lucknow, Uttar Pradesh [Address Pending Documentation]',
    phone: '[Desk Line: Pending Activation]',
    contactEmail: 'contact@mkan2techacademy.com [Provisional]',
    officeHours: 'Mon – Sat: 9:00 AM – 7:00 PM [Provisional]',
    copyright: `© ${currentYear} M KAI² TECH ACADEMY. All rights reserved. Lucknow, Uttar Pradesh.`,
    backgroundColor: '',
  });

  return (
    <footer
      style={footerCms.backgroundColor ? { backgroundColor: footerCms.backgroundColor } : undefined}
      className="bg-navy-900 text-cream-50 border-t border-navy-800"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-8 pb-8 border-b border-navy-800/80">
          {/* Logo & Tagline */}
          <div className="space-y-2 max-w-sm">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center text-gold-400 font-extrabold text-lg">
                MK²
              </div>
              <span className="text-xl font-bold tracking-tight text-white">
                {footerCms.academyName || 'M KAI² TECH ACADEMY'}
              </span>
            </div>
            <p className="text-sm text-gold-300 font-medium italic">
              {footerCms.description}
            </p>
            <p className="text-xs text-gray-400">
              {footerCms.subDescription}
            </p>
          </div>

          {/* Quick Contact Overview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-gray-300">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-gold-400 shrink-0" />
              <span>{footerCms.address}</span>
            </div>
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-gold-400 shrink-0" />
              <span>{footerCms.phone}</span>
            </div>
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-gold-400 shrink-0" />
              <span>{footerCms.contactEmail}</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-gold-400 shrink-0" />
              <span>{footerCms.officeHours}</span>
            </div>
          </div>
        </div>

        {/* Minimal Bottom Bar: Copyright & Legal Policy Links (always preserved) */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-gray-400">
          <p>{footerCms.copyright}</p>
          <div className="flex items-center gap-6">
            <Link href="/policies/privacy" className="hover:text-gold-300 transition-colors">
              Privacy Policy
            </Link>
            <Link href="/policies/terms" className="hover:text-gold-300 transition-colors">
              Terms & Conditions
            </Link>
            <Link href="/policies/refund-cancellation" className="hover:text-gold-300 transition-colors">
              Refund & Cancellation
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
