'use client';

import React, { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  Users,
  GraduationCap,
  CreditCard,
  Receipt,
  Ticket,
  Award,
  ShieldAlert,
  CheckCircle2,
  Lock,
  Layers,
  HelpCircle,
  TrendingUp,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function AdminExportsPage() {
  const [downloading, setDownloading] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const exportOptions = [
    {
      type: 'students',
      title: 'Registered Students Roster',
      description: 'Complete student registry with verified email, contact, registration dates, and referral codes.',
      icon: Users,
    },
    {
      type: 'courses-batches',
      title: 'Courses & Batches Catalogue',
      description: 'Full syllabus inventory, categories, published statuses, pricing, and validity configuration.',
      icon: Layers,
    },
    {
      type: 'enrollments',
      title: 'Course & Batch Entitlements',
      description: 'Student access rights, product type, validity start, expiration dates, and access statuses.',
      icon: GraduationCap,
    },
    {
      type: 'orders-payments-refunds',
      title: 'Orders, Payments & Refunds Ledger',
      description: 'Detailed purchase ledger including base price, coupon deductions, gateway IDs, and refund status.',
      icon: CreditCard,
    },
    {
      type: 'invoices',
      title: 'Tuition Invoices & Receipts',
      description: 'Sequential invoice records, place of supply (POS), tax configuration flags, and billing details.',
      icon: Receipt,
    },
    {
      type: 'coupons-referrals',
      title: 'Coupons & Referral Rewards',
      description: 'Discount codes, usage quotas, redemption timestamps, and aggregated referral bonus credits.',
      icon: Ticket,
    },
    {
      type: 'certificates',
      title: 'Academic Certificates Ledger',
      description: 'All issued completion credentials, unique certificate numbers, and verified completion dates.',
      icon: Award,
    },
    {
      type: 'tickets',
      title: 'Support & Doubts Tickets',
      description: 'Complete academic doubt and technical tickets, student inquiries, message counts, and resolution SLAs.',
      icon: HelpCircle,
    },
    {
      type: 'revenue',
      title: 'Revenue & Financial Summary',
      description: 'Aggregated gross receipts, approved refund deductions, net collections, and course breakdowns.',
      icon: TrendingUp,
    },
    {
      type: 'audit-logs',
      title: 'Administrative Security Audit Logs',
      description: 'Tamper-evident log of all sensitive admin actions, role changes, refund determinations, and exports.',
      icon: ShieldAlert,
    },
  ];

  const handleDownload = (type: string, format: 'csv' | 'excel') => {
    const key = `${type}_${format}`;
    setDownloading(key);
    setMessage(null);

    // Trigger direct browser download
    const link = document.createElement('a');
    link.href = `/api/admin/super/exports?type=${type}&format=${format}`;
    link.download = `mkan2_export_${type}_${Date.now()}.${format === 'excel' ? 'xls' : 'csv'}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => {
      setDownloading(null);
      setMessage(`Export for '${type}' (${format.toUpperCase()}) initiated and logged to AuditEvent.`);
      setTimeout(() => setMessage(null), 4000);
    }, 1000);
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2.5">
          <span>Administrative Data Exports Center</span>
          <Download className="w-7 h-7 text-amber-400" />
        </h1>
        <p className="text-xs md:text-sm text-slate-400 mt-1">
          Generate structured CSV and Excel spreadsheet exports for institutional accounting, regulatory reporting, and backups.
        </p>
      </div>

      {message && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {/* Security Governance Notice */}
      <div className="p-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200/90 flex items-start gap-3">
        <Lock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <span className="font-bold text-white block">Mandatory Audit Governance Policy</span>
          <p className="leading-relaxed">
            Every administrative data export request is strictly authorized to Super Administrators only and is automatically recorded in the immutable security <span className="font-mono text-amber-300">AuditEvent</span> ledger, capturing administrative credentials, export category, format, and network IP.
          </p>
        </div>
      </div>

      {/* Grid of Export Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {exportOptions.map((opt) => {
          const Icon = opt.icon;
          const isCsvLoading = downloading === `${opt.type}_csv`;
          const isExcelLoading = downloading === `${opt.type}_excel`;
          return (
            <div
              key={opt.type}
              className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 hover:border-slate-700 transition-all flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-amber-400">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-white">{opt.title}</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {opt.description}
                  </p>
                </div>
              </div>

              <div className="pt-2 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isCsvLoading || isExcelLoading}
                  onClick={() => handleDownload(opt.type, 'csv')}
                  className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-all flex items-center justify-center gap-1.5 border border-slate-700 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5 text-amber-400" />
                  <span>{isCsvLoading ? 'Exporting...' : 'CSV'}</span>
                </button>

                <button
                  type="button"
                  disabled={isCsvLoading || isExcelLoading}
                  onClick={() => handleDownload(opt.type, 'excel')}
                  className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-md disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{isExcelLoading ? 'Exporting...' : 'Excel (.xls)'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
