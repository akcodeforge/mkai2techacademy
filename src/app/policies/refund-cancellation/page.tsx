import React from 'react';
import Link from 'next/link';
import { getSessionUser } from '@/lib/auth/session';
import { getPublishedSiteSection } from '@/lib/cms/siteContent';
import GlobalNavbar from '@/components/layout/GlobalNavbar';
import Footer from '@/components/layout/Footer';
import GlobalWhatsApp from '@/components/layout/GlobalWhatsApp';
import { RefreshCw, CheckCircle2, AlertTriangle, FileText, ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function RefundCancellationPage() {
  const user = await getSessionUser();
  const cms = await getPublishedSiteSection('policy_refund', { heading: 'Refund & Cancellation Policy', body: '' });
  return (
    <div className="min-h-screen flex flex-col bg-cream-50 selection:bg-gold-500 selection:text-navy-900 text-left">
      <GlobalNavbar user={user} />

      <main className="flex-1 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 w-full">
        <div className="mb-8 space-y-2">
          <span className="text-xs font-bold uppercase tracking-wider text-burgundy-700 bg-burgundy-50 px-3 py-1 rounded-full">
            Fair Student Guarantee
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-navy-900 tracking-tight">
            {cms.heading}
          </h1>
          <p className="text-xs text-gray-500">
            Effective Date: November 8, 2026 | Version: 1.0 (Master Compliance)
          </p>
        </div>

        <div className="bg-white rounded-3xl p-8 sm:p-12 border border-navy-100 shadow-xs space-y-8 text-sm text-gray-700 leading-relaxed">
          {/* Summary Box */}
          <div className="p-6 bg-cream-50 rounded-2xl border border-navy-100 space-y-3">
            <h2 className="text-base font-bold text-navy-900 flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-burgundy-700" />
              <span>14-Day / Less Than 20% Watch Guarantee</span>
            </h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              We stand behind the quality of our academic courses and batches. If you are not satisfied with your purchase, you may request a refund within <strong>14 calendar days</strong> of enrollment, provided you have watched <strong>less than 20% of the unique lectures</strong> in the enrolled curriculum.
            </p>
          </div>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">1. Eligibility Criteria for Refund</h2>
            <p>
              To qualify for an approved refund under our Master Policy, all of the following conditions must be met:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-navy-900">14-Day Timeline:</strong> The refund request must be lodged within 14 calendar days from the date and timestamp of successful payment confirmation.
              </li>
              <li>
                <strong className="text-navy-900">Less Than 20% Consumption:</strong> The student must have viewed less than 20% of the total unique lectures comprising the course or batch. This is mathematically calculated and verified via the system&apos;s automated lecture progress database records.
              </li>
              <li>
                <strong className="text-navy-900">Single Course / Batch Evaluation:</strong> Refunds apply on an individual course or cohort enrollment basis.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">2. Ineligibility & Disqualifications</h2>
            <p>A refund request will be automatically rejected under the following conditions:</p>
            <ul className="list-disc pl-5 space-y-2">
              <li>More than 14 calendar days have elapsed since the date of purchase.</li>
              <li>The student has watched 20% or more of the course or batch lectures.</li>
              <li>The student account was terminated or suspended due to violations of intellectual property terms, account sharing, or piracy attempts.</li>
              <li>Courses purchased with full promotional or complimentary credits.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">3. Deductions & Statutory Invoicing Adjustments</h2>
            <p>
              Upon approval of a refund request:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-navy-900">Payment Gateway Charges:</strong> Non-refundable convenience fees charged by third-party payment gateways (Cashfree / UPI / Card networks, typically ~2%) may be deducted from the refund sum.
              </li>
              <li>
                <strong className="text-navy-900">Tax Credit Note:</strong> An official Credit Note adjusting the original invoice will be generated and issued to the student, reflecting applicable statutory tax adjustments.
              </li>
              <li>
                <strong className="text-navy-900">Disbursement Window:</strong> Approved refunds are credited directly back to the original source payment method (Bank Account, UPI, or Credit/Debit Card) within 5 to 7 business days.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-navy-900">4. How to Submit a Refund Request</h2>
            <p>
              Refund requests must be formally initiated through the student portal to maintain an immutable audit trail:
            </p>
            <ol className="list-decimal pl-5 space-y-1.5">
              <li>Log in to your student account at <Link href="/student/dashboard" className="text-burgundy-700 underline font-semibold">Student Dashboard</Link>.</li>
              <li>Navigate to <strong className="text-navy-900">My Orders & Invoices</strong>.</li>
              <li>Locate your purchase and click <strong className="text-navy-900">Request Refund</strong>.</li>
              <li>The system will automatically calculate your unique lecture watch percentage and confirm eligibility.</li>
            </ol>
            <p className="text-xs text-gray-500 mt-2">
              For assistance regarding any pending refund, please contact our administrative desk at <a href="mailto:support@mkan2techacademy.com" className="text-burgundy-700 underline font-semibold">support@mkan2techacademy.com</a> with your Order ID.
            </p>
          </section>
        </div>
      </main>

      <GlobalWhatsApp />
      <Footer />
    </div>
  );
}
