import React from 'react';
import { MapPin, Phone, Mail, Clock, MessageCircle, AlertCircle } from 'lucide-react';
import { ACADEMY_CONFIG } from '@/lib/config/academyConfig';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';

export default async function ContactLocation() {
  const { campusAddress, emails, phoneWhatsApp, officeHours, mapLocation } = ACADEMY_CONFIG;
  const cms = await getPublishedSiteSection('contact_page', {
    subtitle: 'Academy Contact & Location',
    heading: 'Institutional Registry & Desk',
    description:
      'Official academy contact information for student admissions and inquiries in Lucknow, Uttar Pradesh.',
    address: campusAddress.displayAddress,
    phone: phoneWhatsApp.displayNumber,
    email: emails.admissions,
    isVisible: true,
  });

  if (cms.isVisible === false) return null;

  return (
    <section className="py-24 bg-white border-b border-navy-100/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-2xl mx-auto mb-16 space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3.5 py-1.5 rounded-full">
            {cms.subtitle}
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-navy-900 tracking-tight">
            {cms.heading}
          </h2>
          <p className="text-base text-gray-600">
            {cms.description}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch text-left">
          {/* Left Column: Direct Contact Info (PRD §5: NO ENQUIRY FORM) */}
          <div className="lg:col-span-5 bg-cream-50/70 p-8 sm:p-10 rounded-3xl border border-navy-100 flex flex-col justify-between space-y-8">
            <div className="space-y-6">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-navy-800 bg-navy-100 px-2.5 py-1 rounded-md">
                  Lucknow Campus Desk
                </span>
                <h3 className="text-2xl font-bold text-navy-900 mt-2">
                  M KAI² TECH ACADEMY
                </h3>
                <p className="text-xs text-burgundy-800 font-medium italic mt-0.5">
                  “Give Us Chance To Improve Your Life”
                </p>
              </div>

              <div className="space-y-4 text-sm text-gray-700">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-navy-100 text-navy-900 flex items-center justify-center shrink-0">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-navy-900">Campus Address</p>
                    <p className="text-gray-600 leading-relaxed text-xs sm:text-sm">
                      {cms.address || campusAddress.displayAddress}
                    </p>
                    <span className="text-[11px] text-amber-700 font-medium block mt-0.5">
                      ({campusAddress.statusLabel})
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-navy-100 text-navy-900 flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-navy-900">Official Telephone</p>
                    <span className="text-xs sm:text-sm text-gray-700 font-medium block">
                      {cms.phone || phoneWhatsApp.displayNumber}
                    </span>
                    <span className="text-[11px] text-amber-700 font-medium block mt-0.5">
                      ({phoneWhatsApp.statusLabel})
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-navy-100 text-navy-900 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-navy-900">Admissions Email</p>
                    <span className="text-xs sm:text-sm text-burgundy-800 font-semibold block">
                      {emails.admissions}
                    </span>
                    <span className="text-[11px] text-amber-700 font-medium block mt-0.5">
                      ({emails.statusLabel})
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-navy-100 text-navy-900 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="font-bold text-navy-900">Counseling Desk Hours</p>
                    <p className="text-gray-600 text-xs sm:text-sm">{officeHours.weekdays}</p>
                    <p className="text-gray-500 text-xs">{officeHours.sunday}</p>
                    <span className="text-[11px] text-amber-700 font-medium block mt-0.5">
                      ({officeHours.statusLabel})
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Direct WhatsApp Action Container */}
            <div className="pt-6 border-t border-navy-100">
              {phoneWhatsApp.isConfigured ? (
                <a
                  href={`https://wa.me/${phoneWhatsApp.rawNumber}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white font-bold text-sm shadow-md transition-all"
                >
                  <MessageCircle className="w-5 h-5 fill-current" />
                  <span>Message on WhatsApp</span>
                </a>
              ) : (
                <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 text-amber-900 text-xs flex items-center gap-3">
                  <AlertCircle className="w-5 h-5 text-amber-700 shrink-0" />
                  <span>
                    Direct WhatsApp counseling desk is pending official telecom activation. Inquiries are handled via administrative tickets.
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Campus Geocode Placeholder Frame */}
          <div className="lg:col-span-7 rounded-3xl overflow-hidden border border-navy-100 shadow-md min-h-[380px] relative bg-gradient-to-br from-navy-900 to-navy-950 p-8 sm:p-12 flex flex-col justify-center text-white">
            <div className="max-w-md space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-gold-400/10 text-gold-400 flex items-center justify-center border border-gold-400/20">
                <MapPin className="w-6 h-6" />
              </div>
              <h3 className="text-2xl font-extrabold text-cream-50">
                Lucknow Institutional Campus
              </h3>
              <p className="text-sm text-gray-300 leading-relaxed">
                M KAI² TECH ACADEMY is rooted in Lucknow, Uttar Pradesh. To maintain absolute documentation accuracy, physical interactive map pins are published only after official geocoding confirmation by institute authorities.
              </p>
              <div className="p-4 rounded-xl bg-navy-800/80 border border-navy-700/60 text-xs text-gold-300 space-y-1">
                <p className="font-bold">Campus Verification Status:</p>
                <p className="text-gray-300">{mapLocation.statusLabel}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
