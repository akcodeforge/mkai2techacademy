import React from 'react';
import { getSessionUser } from '@/lib/auth/session';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import { ShieldAlert, BookOpen, Scale, Lock } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function TermsOfServicePage() {
  const user = await getSessionUser();
  const cms = await getPublishedSiteSection('policy_terms', { heading: 'Terms of Service', body: '' });
  return (
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900 text-left">
      <GlobalNavbar user={user} />

      <main className="flex-1 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 w-full">
        <div className="mb-8 space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3 py-1 rounded-full">
            Legal & Compliance
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-navy-900 tracking-tight">
            {cms.heading}
          </h1>
          <p className="text-xs text-gray-500">
            Effective Date: November 8, 2026 | Version: 1.0 (Master Compliance)
          </p>
        </div>

        <div className="bg-white rounded-3xl p-8 sm:p-12 border border-navy-100 shadow-xs space-y-8 text-sm text-gray-700 leading-relaxed">
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">1. Acceptance of Terms</h2>
            <p>
              By accessing, browsing, registering for an account, or purchasing courses or cohort batches at M KAI² TECH ACADEMY (“Academy”, “we”, “us”), you agree to be bound by these Terms of Service (“Terms”). If you do not agree with any part of these Terms, you must discontinue using our services immediately.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">2. Account Registration & Single-Device Policy</h2>
            <p>
              Students authenticate through Google OAuth. You agree that your account credentials and access rights are non-transferable:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-navy-900">Single Active Video Viewing Session:</strong> In strict compliance with Master PRD v1.0, only one active video streaming session is permitted per student account at any given time. If you initiate playback on a second device or browser tab, the earlier session will be automatically terminated or blocked.
              </li>
              <li>
                <strong className="text-navy-900">Accurate Profile Information:</strong> You agree to provide genuine state, city, and address information during profile completion to ensure legal tax classification under Uttar Pradesh GST guidelines.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">3. Intellectual Property & Anti-Piracy Protection</h2>
            <p>
              All video recordings, audio lectures, lesson notes, diagrams, question sets, and software interfaces are the exclusive proprietary intellectual property of M KAI² TECH ACADEMY:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-navy-900">Strictly View-Only Access:</strong> All course videos and PDF study notes are licensed to you on a revocable, non-exclusive, non-transferable view-only basis for the duration of your validity period.
              </li>
              <li>
                <strong className="text-navy-900">Prohibition of Downloading & Redistribution:</strong> You are strictly prohibited from downloading, extracting, scraping, redistributing, publicly broadcasting, or commercially reselling any academy videos or course materials.
              </li>
              <li>
                <strong className="text-navy-900">Content Integrity & Account Sanctions:</strong> Access is provided exclusively for bona fide personal educational study. Detection of unauthorized account sharing, mass content scraping, or commercial exploitation will result in immediate session termination, entitlement revocation, and statutory legal remedies under the Indian Copyright Act 1957.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">4. Payment Terms & Invoicing</h2>
            <p>
              All course and batch tuition fees are quoted in Indian Rupees (INR). Applicable statutory taxes, once formally confirmed by the Academy&apos;s accountant, are itemized on official tax invoices generated upon order clearance through Cashfree Payments.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">5. Limitation of Liability</h2>
            <p>
              M KAI² TECH ACADEMY provides academic and vocational coaching with genuine diligence. However, the Academy does not guarantee specific exam rankings, entrance cut-offs, or employment offers. We are not liable for temporary service interruptions due to upstream internet connectivity issues or third-party infrastructure failures.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">6. Governing Law & Exclusive Jurisdiction</h2>
            <p>
              These Terms and any dispute or claim arising out of or in connection with them shall be governed by and construed in accordance with the laws of the Republic of India. Any legal proceedings shall be subject to the exclusive jurisdiction of the competent courts located in <strong>Lucknow, Uttar Pradesh, India</strong>.
            </p>
          </section>
        </div>
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
