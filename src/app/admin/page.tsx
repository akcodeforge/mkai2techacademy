'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BarChart3,
  QrCode,
  Award,
  LifeBuoy,
  Download,
  Trash2,
  Users,
  RotateCcw,
  ShieldAlert,
  Settings,
  FileText,
  GraduationCap,
  Layers,
  DollarSign,
  Clock,
  Activity,
  Lock,
  RefreshCw,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

type NavCard = {
  title: string;
  description: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
};

const NAV_CARDS: NavCard[] = [
  { title: 'Analytics', description: 'Revenue, enrollments, and platform metrics', href: '/admin/analytics', icon: BarChart3 },
  { title: 'UPI Payments & QR', description: 'Verify manual UPI proofs and QR settings', href: '/admin/upi-payments', icon: QrCode },
  { title: 'Certificates', description: 'Eligibility review and certificate issuance', href: '/admin/certificates', icon: Award },
  { title: 'Support & Doubts', description: 'Student tickets and academic doubts', href: '/admin/tickets', icon: LifeBuoy },
  { title: 'Exports', description: 'Download financial and operational reports', href: '/admin/exports', icon: Download },
  { title: 'Recycle Bin', description: 'Soft-deleted items, restore, and purge', href: '/admin/recycle-bin', icon: Trash2 },
  { title: 'Admin Management', description: 'Batch Admins, assignments, and D2 resets', href: '/admin/admins', icon: Users, badge: 'API Ready' },
  { title: 'Refund Management', description: 'Refund approvals and credit notes', href: '/admin/refunds', icon: RotateCcw, badge: 'API Ready' },
  { title: 'Audit Logs', description: 'Immutable security and admin audit trail', href: '/admin/audit-logs', icon: ShieldAlert, badge: 'API Ready' },
  { title: 'Platform Settings', description: 'Global operational configuration', href: '/admin/settings', icon: Settings, badge: 'API Ready' },
  { title: 'CMS Management', description: 'Faculty, FAQs, popups, and testimonials', href: '/admin/cms', icon: FileText, badge: 'API Ready' },
];

export default function SuperAdminOverviewPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [analytics, setAnalytics] = useState<any>(null);
  const [pendingUpiCount, setPendingUpiCount] = useState<number | null>(null);
  const [activeBatchAdminsCount, setActiveBatchAdminsCount] = useState<number | null>(null);
  const [recentActivity, setRecentActivity] = useState<any[]>([]);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const analyticsRes = await fetch('/api/admin/super/analytics?range=all');
      if (analyticsRes.status === 401) {
        router.replace('/admin/login');
        return;
      }
      if (analyticsRes.status === 403) {
        setForbidden(true);
        setLoading(false);
        return;
      }
      if (analyticsRes.ok) {
        setAnalytics(await analyticsRes.json());
      }

      const [upiRes, adminsRes, activityRes] = await Promise.allSettled([
        fetch('/api/admin/super/upi-payments'),
        fetch('/api/admin/super/admins'),
        fetch('/api/admin/super/audit-logs?limit=6'),
      ]);

      if (upiRes.status === 'fulfilled' && upiRes.value.ok) {
        const upiJson = await upiRes.value.json();
        const orders = Array.isArray(upiJson?.data) ? upiJson.data : [];
        const pendingSubmissions = orders.reduce((count: number, order: any) => {
          const subs = Array.isArray(order?.submissions) ? order.submissions : [];
          return count + subs.filter((s: any) => s?.status === 'PENDING_VERIFICATION').length;
        }, 0);
        setPendingUpiCount(pendingSubmissions);
      } else {
        setPendingUpiCount(null);
      }

      if (adminsRes.status === 'fulfilled' && adminsRes.value.ok) {
        const adminsJson = await adminsRes.value.json();
        const admins = Array.isArray(adminsJson?.admins) ? adminsJson.admins : Array.isArray(adminsJson?.data) ? adminsJson.data : [];
        setActiveBatchAdminsCount(admins.filter((a: any) => a?.role === 'BATCH_ADMIN' && a?.isActive !== false).length);
      } else {
        setActiveBatchAdminsCount(null);
      }

      if (activityRes.status === 'fulfilled' && activityRes.value.ok) {
        const actJson = await activityRes.value.json();
        const items = Array.isArray(actJson?.logs) ? actJson.logs : [];
        setRecentActivity(items.slice(0, 6));
      } else {
        setRecentActivity([]);
      }
    } catch (err) {
      console.error('Failed to load Super Admin overview:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  if (forbidden) {
    return (
      <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#8A273D]/30 bg-white p-8 shadow-sm text-center">
          <Lock className="w-10 h-10 text-[#8A273D] mx-auto mb-3" />
          <h1 className="text-xl font-bold mb-2">Super Admin Access Required</h1>
          <p className="text-sm text-[#0F1E36]/70">
            This overview is restricted to <span className="font-semibold">SUPER_ADMIN</span> accounts.
          </p>
        </div>
      </main>
    );
  }

  const totalRevenue =
    typeof analytics?.financials?.grossRevenue === 'number'
      ? `₹${analytics.financials.grossRevenue.toLocaleString('en-IN')}`
      : 'Unavailable';
  const totalStudents =
    typeof analytics?.platform?.totalStudents === 'number'
      ? analytics.platform.totalStudents.toLocaleString('en-IN')
      : 'Unavailable';
  const totalCourses =
    typeof analytics?.platform?.totalCourses === 'number'
      ? analytics.platform.totalCourses.toLocaleString('en-IN')
      : Array.isArray(analytics?.courses)
        ? analytics.courses.length.toLocaleString('en-IN')
        : 'Unavailable';
  const totalBatches =
    typeof analytics?.platform?.totalBatches === 'number'
      ? analytics.platform.totalBatches.toLocaleString('en-IN')
      : 'Unavailable';

  const stats = [
    { label: 'Total Students', value: totalStudents, icon: GraduationCap },
    { label: 'Total Courses', value: totalCourses, icon: Layers },
    { label: 'Total Batches', value: totalBatches, icon: Layers },
    { label: 'Total Revenue', value: totalRevenue, icon: DollarSign },
    { label: 'Pending UPI Verifications', value: pendingUpiCount !== null ? String(pendingUpiCount) : 'Unavailable', icon: Clock },
    { label: 'Active Batch Admins', value: activeBatchAdminsCount !== null ? String(activeBatchAdminsCount) : 'Unavailable', icon: Users },
  ];

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#D4AF37]/30 pb-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#8A273D]">M KAI² TECH ACADEMY</p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1E36] mt-1">Super Admin Dashboard</h1>
          </div>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="inline-flex items-center gap-2 self-start sm:self-auto rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-sm font-medium hover:bg-[#0F1E36]/90 disabled:opacity-60 transition"
          >
            <RefreshCw className={`w-4 h-4 text-[#D4AF37] ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </header>

        {/* Overview Statistics */}
        <section aria-label="Overview Statistics">
          <h2 className="text-lg font-semibold mb-4 text-[#0F1E36]">Overview Statistics</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {stats.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm flex items-center justify-between"
                >
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-[#0F1E36]/60">{item.label}</p>
                    <p className="text-2xl font-bold text-[#0F1E36] mt-1">{loading ? '…' : item.value}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-[#FAF7F0] border border-[#D4AF37]/30">
                    <Icon className="w-5 h-5 text-[#8A273D]" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Quick Navigation */}
        <section aria-label="Quick Navigation">
          <h2 className="text-lg font-semibold mb-4 text-[#0F1E36]">Quick Navigation</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {NAV_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.title}
                  href={card.href}
                  className="group rounded-xl border border-[#0F1E36]/10 bg-white p-5 shadow-sm hover:border-[#D4AF37] hover:shadow-md transition flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div className="p-2.5 rounded-lg bg-[#0F1E36] text-[#D4AF37]">
                        <Icon className="w-5 h-5" />
                      </div>
                      {card.badge ? (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FAF7F0] text-[#8A273D] border border-[#8A273D]/20">
                          {card.badge}
                        </span>
                      ) : null}
                    </div>
                    <h3 className="font-semibold text-[#0F1E36] group-hover:text-[#8A273D] transition">{card.title}</h3>
                    <p className="text-xs text-[#0F1E36]/65 mt-1">{card.description}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Recent Platform Activity */}
        <section aria-label="Recent Platform Activity" className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <Activity className="w-5 h-5 text-[#8A273D]" />
            <h2 className="text-lg font-semibold text-[#0F1E36]">Recent Platform Activity</h2>
          </div>
          {loading ? (
            <p className="text-sm text-[#0F1E36]/60">Loading recent activity…</p>
          ) : recentActivity.length === 0 ? (
            <p className="text-sm text-[#0F1E36]/60">No recent activity reported.</p>
          ) : (
            <ul className="divide-y divide-[#0F1E36]/10">
              {recentActivity.map((ev: any, idx: number) => (
                <li key={ev.id || idx} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm">
                  <span className="font-medium text-[#0F1E36]">{ev.action || ev.type || 'Activity'}</span>
                  <span className="text-xs text-[#0F1E36]/60">
                    {ev.createdAt ? new Date(ev.createdAt).toLocaleString('en-IN') : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
