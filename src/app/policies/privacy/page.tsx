import React from 'react';
import { getSessionUser } from '@/lib/auth/session';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import { Shield, Lock, FileText, CheckCircle2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function PrivacyPolicyPage() {
  const user = await getSessionUser();
  const cms = await getPublishedSiteSection('policy_privacy', { heading: 'Privacy Policy', body: '' });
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
            <h2 className="text-lg font-bold text-navy-900">1. Introduction & Overview</h2>
            <p>
              M KAI² TECH ACADEMY (“Academy”, “we”, “us”, or “our”), located in Lucknow, Uttar Pradesh, India, is committed to safeguarding the privacy and personal data of our students, website visitors, and administrators. This Privacy Policy details the types of information we collect, how it is processed and protected, and your rights in accordance with the Digital Personal Data Protection (DPDP) Act 2023, the Information Technology Act 2000, and applicable Indian data regulations.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">2. Personal Data We Collect</h2>
            <p>We collect information necessary to provide our educational services and comply with statutory tax regulations:</p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-navy-900">Identity & Contact Data:</strong> Full Name, Email Address (via Google OAuth 2.0 verification), Mobile Number, Street Address, City, State, and Pincode (mandatory for GST invoicing and regional tax classification).
              </li>
              <li>
                <strong className="text-navy-900">Technical & Device Data:</strong> IP Address, Browser User Agent, operating system, and hardware identifiers required to enforce our single active video session policy and maintain account security.
              </li>
              <li>
                <strong className="text-navy-900">Course & Progress Records:</strong> Lecture view timestamps, completed percentages, playback duration, and support ticket correspondence.
              </li>
              <li>
                <strong className="text-navy-900">Payment & Invoicing Records:</strong> Order IDs, transaction reference codes, GST tax amounts, and official tax invoices. We do <em>not</em> collect or store credit card numbers, CVVs, or Net Banking credentials; all monetary transactions are handled by Cashfree Payments, an RBI-licensed payment aggregator.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">3. Purpose and Legal Basis for Processing</h2>
            <p>We process your personal information strictly for the following purposes:</p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>Enabling secure authentication via Google OAuth and managing your student profile.</li>
              <li>Provisioning digital access to enrolled recorded courses, batches, and view-only materials.</li>
              <li>Issuing statutory GST-compliant invoices and credit notes as mandated by the Government of Uttar Pradesh and the Government of India.</li>
              <li>Detecting and mitigating unauthorized account sharing, credential misuse, and simultaneous multi-device streaming.</li>
              <li>Providing dedicated student academic query resolution through our support ticket system.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">4. Information Sharing & Third Parties</h2>
            <p>
              We maintain a strict anti-selling policy: <strong>we do not sell, rent, or trade student personal information under any circumstance</strong>. We share minimal necessary data only with authorized service providers under strict data processing agreements:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li><strong>Payment Aggregator:</strong> Cashfree Payments (for processing UPI, card, and net banking transactions).</li>
              <li><strong>Cloud & Hosting Infrastructure:</strong> Cloudflare and production database providers for encrypted data storage and secure video stream distribution.</li>
              <li><strong>Statutory Authorities:</strong> If required by Indian law, court order, or governmental tax authority.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">5. Data Security & Storage</h2>
            <p>
              All communication between your browser and our servers is secured with TLS 1.3 encryption. Passwords for administrative accounts and recovery codes are hashed using industry-standard bcrypt algorithms. Database audit logs are protected with append-only database triggers to ensure tamper resistance.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">6. Student Rights & Contact</h2>
            <p>
              Under Indian data protection laws, you have the right to review your registered profile details, request correction of erroneous data, or seek assistance with account queries. For privacy-related inquiries, contact our Data Protection Officer at:
            </p>
            <div className="p-4 bg-navy-50 rounded-xl border border-navy-100 text-xs space-y-1">
              <p className="font-bold text-navy-900">Privacy & Compliance Desk — M KAI² TECH ACADEMY</p>
              <p>Hazratganj, Lucknow, Uttar Pradesh – 226001, India</p>
              <p>Email: <a href="mailto:support@mkan2techacademy.com" className="text-burgundy-700 underline font-semibold">support@mkan2techacademy.com</a></p>
            </div>
          </section>
        </div>
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
