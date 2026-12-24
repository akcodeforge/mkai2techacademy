'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  HelpCircle,
  Award,
  Download,
  Trash2,
  Shield,
  LogOut,
  Users,
  Settings,
  Layers,
  ChevronRight,
  Radio,
  QrCode,
  KeyRound,
  LayoutDashboard,
  RotateCcw,
  ShieldAlert,
  FileText,
  Menu,
  X,
  BookOpen,
} from 'lucide-react';
import AdminChangePasswordModal from '@/components/admin/AdminChangePasswordModal';
import AdminAccountSecurityModal from '@/components/admin/AdminAccountSecurityModal';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  const [adminUser, setAdminUser] = useState<{
    id: string;
    name: string;
    email: string;
    role: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showAccountSecurity, setShowAccountSecurity] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  const isPublicAdminAuthPage =
    pathname === '/admin/login' || pathname === '/admin/reset-password';

  useEffect(() => {
    if (isPublicAdminAuthPage) {
      setLoading(false);
      return;
    }

    let active = true;

    async function loadAdminProfile() {
      try {
        const superRes = await fetch('/api/admin/super/settings', { cache: 'no-store' });
        if (!active) return;

        if (superRes.ok) {
          setAdminUser({
            id: 'super-admin',
            name: 'Super Administrator',
            email: 'Verified Session',
            role: 'SUPER_ADMIN',
          });
          return;
        }

        if (superRes.status === 403) {
          const batchRes = await fetch('/api/admin/batch/analytics', { cache: 'no-store' });
          if (!active) return;

          if (batchRes.ok) {
            setAdminUser({
              id: 'batch-admin',
              name: 'Batch Administrator',
              email: 'Verified Session',
              role: 'BATCH_ADMIN',
            });
            return;
          }
        }

        setAdminUser(null);
        router.replace('/admin/login');
      } catch {
        if (!active) return;
        setAdminUser(null);
        router.replace('/admin/login');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadAdminProfile();
    return () => {
      active = false;
    };
  }, [pathname, router]);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      router.push('/admin/login');
    } catch {
      router.push('/admin/login');
    }
  };

  if (isPublicAdminAuthPage) {
    return <>{children}</>;
  }

  const isSuper = adminUser?.role === 'SUPER_ADMIN';

  const navItems = [
    { name: 'Dashboard', href: '/admin', icon: LayoutDashboard, superOnly: true },
    { name: 'Courses', href: '/admin/courses', icon: BookOpen, superOnly: true },
    { name: 'Batches', href: '/admin/batches', icon: Layers, superOnly: true },
    { name: 'Students', href: '/admin/students', icon: Users, superOnly: true },
    { name: 'My Assigned Batches', href: '/admin/my-batches', icon: Layers, superOnly: false, batchOnly: true },
    { name: 'Analytics & Live Activity', href: '/admin/analytics', icon: BarChart3, superOnly: true },
    { name: 'UPI Payments & QR', href: '/admin/upi-payments', icon: QrCode, superOnly: true },
    { name: 'Support & Doubts Desk', href: '/admin/tickets', icon: HelpCircle, superOnly: false },
    { name: 'Certificates Issuance', href: '/admin/certificates', icon: Award, superOnly: true },
    { name: 'Data Exports', href: '/admin/exports', icon: Download, superOnly: true },
    { name: 'Recycle Bin (30d)', href: '/admin/recycle-bin', icon: Trash2, superOnly: true },
    { name: 'Admin Management', href: '/admin/admins', icon: Users, superOnly: true },
    { name: 'Assignments', href: '/admin/assignments', icon: Users, superOnly: true },
    { name: 'Refund Management', href: '/admin/refunds', icon: RotateCcw, superOnly: true },
    { name: 'Audit Logs', href: '/admin/audit-logs', icon: ShieldAlert, superOnly: true },
    { name: 'Platform Settings', href: '/admin/settings', icon: Settings, superOnly: true },
    { name: 'CMS Management', href: '/admin/cms', icon: FileText, superOnly: true },
  ];

  if (loading || !adminUser) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">{loading ? 'Verifying Administration Session...' : 'Redirecting to Admin Login...'}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 flex text-slate-200 overflow-x-hidden">
      {/* Mobile Backdrop */}
      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0 min-h-screen transform transition-transform duration-200 md:static md:translate-x-0 ${mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center font-black text-lg shadow-md">
              M²
            </div>
            <div>
              <span className="font-bold text-white text-base block leading-tight">
                M KAI² TECH
              </span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  {isSuper ? 'Super Admin' : 'Batch Admin'}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            if (item.superOnly && !isSuper) return null;
            if (item.batchOnly && isSuper) return null;
            const isActive =
              item.href === '/admin'
                ? pathname === '/admin'
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${isActive
                  ? 'bg-amber-500 text-slate-950 shadow-md font-bold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                  }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-slate-950' : 'text-slate-400'}`} />
                <span>{item.name}</span>
              </Link>
            );
          })}
        </nav>

        {/* Live Broadcast / System Status Pill */}
        <div className="p-4 mx-3 mb-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center gap-2.5">
          <Radio className="w-4 h-4 text-emerald-400 animate-pulse shrink-0" />
          <div className="text-[11px] leading-tight">
            <span className="block font-bold text-white">Live Monitoring</span>
            <span className="text-slate-400">Strict RBAC Enforced</span>
          </div>
        </div>

        {/* User & Logout */}
        <div className="p-4 border-t border-slate-800 flex items-center justify-between">
          <div className="min-w-0 pr-2">
            <span className="text-xs font-bold text-white block truncate">{adminUser?.name}</span>
            <span className="text-[10px] text-slate-400 block truncate">{adminUser?.email}</span>
          </div>
          <button
            onClick={handleLogout}
            title="Logout Admin Session"
            className="p-2 rounded-lg text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="min-h-16 py-2 bg-slate-900 border-b border-slate-800 px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2 sticky top-0 z-30">
          <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              className="md:hidden p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Shield className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-semibold text-slate-200 truncate">Administrative Governance Desk</span>
            <span className="hidden sm:inline">&bull;</span>
            <span className="hidden sm:inline whitespace-nowrap">Master PRD v1.0 Compliant</span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowAccountSecurity(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 font-semibold transition-colors"
            >
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              <span>2FA &amp; Recovery</span>
            </button>
            <button
              type="button"
              onClick={() => setShowChangePassword(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700 font-semibold transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>Change Password</span>
            </button>
            <Link
              href="/courses"
              className="text-xs text-slate-400 hover:text-amber-400 font-medium transition-colors"
            >
              Public Site &rarr;
            </Link>
          </div>
        </header>

        <main className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full overflow-y-auto">
          {children}
        </main>
      </div>

      <AdminChangePasswordModal
        isOpen={showChangePassword}
        onClose={() => setShowChangePassword(false)}
      />
      <AdminAccountSecurityModal
        isOpen={showAccountSecurity}
        onClose={() => setShowAccountSecurity(false)}
        isSuper={Boolean(isSuper)}
      />
    </div>
  );
}
