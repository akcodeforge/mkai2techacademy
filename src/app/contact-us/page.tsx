import React from 'react';
import { getSessionUser } from '@/lib/auth/session';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import {
  MapPin,
  Phone,
  Mail,
  Clock,
  MessageCircle,
  HelpCircle,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { ACADEMY_CONFIG } from '@/lib/config/academyConfig';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';

export const dynamic = 'force-dynamic';

export default async function ContactUsPage() {
  const user = await getSessionUser();
  const { campusAddress, emails, phoneWhatsApp, officeHours, mapLocation } = ACADEMY_CONFIG;
  const contactCms = await getPublishedSiteSection('contact_page', {
    heading: 'Connect With Our Academic Desk',
    description: '',
    email: emails.support,
    phone: phoneWhatsApp,
    officeHours,
  });

  return (
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900 text-left">
      <GlobalNavbar user={user} />

      <main className="flex-1 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 w-full">
        {/* Header Title */}
        <div className="text-center max-w-3xl mx-auto mb-14 space-y-4">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3.5 py-1.5 rounded-full">
            Institutional Registry & Desk
          </span>
          <h1 className="text-3xl sm:text-5xl font-extrabold text-navy-900 tracking-tight">
            {contactCms.heading}
          </h1>
          <p className="text-base text-gray-600 leading-relaxed">
            Official academy contact channels for student admissions, course counseling, and administrative queries in Lucknow, Uttar Pradesh.
          </p>
        </div>

        {/* Contact Info Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
          {/* Address Card */}
          <div className="bg-white p-6 rounded-3xl border border-navy-100 shadow-xs space-y-3">
            <div className="w-10 h-10 rounded-xl bg-navy-100 text-navy-900 flex items-center justify-center">
              <MapPin className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold text-navy-900">Campus Address</h2>
            <p className="text-xs text-gray-700 leading-relaxed font-medium">
              M KAI² TECH ACADEMY<br />
              {campusAddress.displayAddress}
            </p>
            <span className="text-[11px] text-amber-700 font-semibold block">
              [{campusAddress.statusLabel}]
            </span>
          </div>

          {/* WhatsApp Direct Card */}
          <div className="bg-white p-6 rounded-3xl border border-navy-100 shadow-xs space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <MessageCircle className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold text-navy-900">Official WhatsApp Desk</h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              Admissions & batch counseling channel:
            </p>
            <span className="text-xs font-semibold text-gray-700 block">
              {phoneWhatsApp.displayNumber}
            </span>
            <span className="text-[11px] text-amber-700 font-semibold block">
              [{phoneWhatsApp.statusLabel}]
            </span>
          </div>

          {/* Email Support Card */}
          <div className="bg-white p-6 rounded-3xl border border-navy-100 shadow-xs space-y-3">
            <div className="w-10 h-10 rounded-xl bg-navy-100 text-navy-900 flex items-center justify-center">
              <Mail className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold text-navy-900">Official Correspondence</h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              Admissions: <span className="font-semibold text-navy-900">{emails.admissions}</span>
            </p>
            <p className="text-xs text-gray-600 leading-relaxed">
              Support Desk: <span className="font-semibold text-navy-900">{emails.support}</span>
            </p>
            <span className="text-[11px] text-amber-700 font-semibold block">
              [{emails.statusLabel}]
            </span>
          </div>

          {/* Counseling Timings Card */}
          <div className="bg-white p-6 rounded-3xl border border-navy-100 shadow-xs space-y-3">
            <div className="w-10 h-10 rounded-xl bg-gold-100 text-gold-900 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold text-navy-900">Counseling Desk Hours</h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              <span className="font-semibold text-navy-900">{officeHours.weekdays}</span><br />
              <span className="font-semibold text-navy-900">{officeHours.sunday}</span><br />
              <span className="text-gray-400 text-[11px] block mt-1">{officeHours.holidays}</span>
            </p>
            <span className="text-[11px] text-amber-700 font-semibold block">
              [{officeHours.statusLabel}]
            </span>
          </div>
        </div>

        {/* Location & Counseling Notice (PRD §5: Strict rule: NO enquiry form; WhatsApp is the enquiry channel) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Map Visual / Location Box */}
          <div className="lg:col-span-2 bg-white rounded-3xl border border-navy-100 overflow-hidden shadow-xs">
            <div className="p-6 border-b border-navy-50">
              <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-burgundy-700" />
                <span>Our Lucknow Academy Campus</span>
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                Rooted in Lucknow, Uttar Pradesh. Physical location map is enabled upon confirmed geocode registry.
              </p>
            </div>

            {/* Embedded Interactive Map Frame Placeholder */}
            <div className="w-full h-80 bg-gradient-to-br from-navy-900 to-navy-950 p-8 flex flex-col justify-center items-center text-center text-white space-y-3">
              <MapPin className="w-10 h-10 text-gold-400" />
              <h3 className="text-lg font-bold text-cream-50">Lucknow Campus Location Pin</h3>
              <p className="text-xs text-gray-300 max-w-md">
                {mapLocation.statusLabel}
              </p>
              <span className="text-[11px] px-3 py-1 rounded-full bg-gold-400/20 text-gold-300 border border-gold-400/30">
                Official Address Pending Documentation
              </span>
            </div>
          </div>

          {/* Fast WhatsApp Connect Card */}
          <div className="bg-gradient-to-br from-navy-900 to-navy-950 text-white rounded-3xl p-8 shadow-xl space-y-6">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
              <MessageCircle className="w-6 h-6" />
            </div>

            <div className="space-y-2">
              <h3 className="text-xl font-bold text-cream-50">Admissions Desk Direct Contact</h3>
              <p className="text-xs text-gray-300 leading-relaxed">
                As per our official institute communication protocol, we do not use third-party enquiry capture forms. Inquiries are handled directly via verified academic desk communication.
              </p>
            </div>

            <div className="space-y-3 pt-2 text-xs text-gray-300 border-t border-navy-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Direct admission guidance</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Course syllabus PDFs & curriculum</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Assistance with Manual UPI payments</span>
              </div>
            </div>

            {phoneWhatsApp.isConfigured ? (
              <a
                href={`https://wa.me/${phoneWhatsApp.rawNumber}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Open WhatsApp Chat Now</span>
              </a>
            ) : (
              <div className="p-3 bg-navy-800 rounded-xl border border-navy-700 text-center text-xs text-gold-300">
                WhatsApp desk line activation in progress
              </div>
            )}
          </div>
        </div>
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
