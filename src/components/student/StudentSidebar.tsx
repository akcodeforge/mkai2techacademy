'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  GraduationCap,
  FileText,
  Heart,
  HelpCircle,
  User,
  Award,
  Bell,
  LogOut,
  Sparkles,
  Globe,
} from 'lucide-react';

interface StudentSidebarProps {
  onLogout?: () => void;
}

export default function StudentSidebar({ onLogout }: StudentSidebarProps) {
  const pathname = usePathname();

  const navigation = [
    { name: 'Dashboard', href: '/student/dashboard', icon: LayoutDashboard },
    { name: 'My Courses & Batches', href: '/student/courses', icon: GraduationCap },
    { name: 'My Orders & Invoices', href: '/student/orders', icon: FileText },
    { name: 'Certificates', href: '/student/certificates', icon: Award },
    { name: 'Notifications', href: '/student/notifications', icon: Bell },
    { name: 'Wishlist', href: '/student/wishlist', icon: Heart },
    { name: 'Support & Doubts', href: '/student/tickets', icon: HelpCircle },
    { name: 'My Profile', href: '/student/profile', icon: User },
  ];

  return (
    <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0 min-h-screen text-slate-300">
      {/* Brand Header */}
      <div className="p-5 border-b border-slate-800 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-gradient-to-tr from-amber-500 to-amber-300 flex items-center justify-center text-slate-950 font-black text-lg shadow-md">
          M²
        </div>
        <div>
          <span className="font-bold text-white text-base block leading-tight tracking-wide">
            M KAI² TECH
          </span>
          <span className="text-[10px] text-amber-400 font-semibold uppercase tracking-wider block">
            Student Portal
          </span>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
        <Link
          href="/"
          className="flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-amber-400 hover:bg-slate-800/80 transition-colors border border-amber-500/20 mb-2"
        >
          <Globe className="w-4 h-4 shrink-0" />
          <span>Visit Website</span>
        </Link>
        {navigation.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.name}
              href={item.href}
              className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
              <span>{item.name}</span>
            </Link>
          );
        })}
      </nav>

      {/* Referral Program Pill */}
      <div className="p-4 mx-3 mb-4 rounded-xl bg-gradient-to-br from-amber-500/10 to-amber-600/5 border border-amber-500/20 text-center">
        <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-400 mb-1">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Refer & Earn</span>
        </div>
        <p className="text-[11px] text-slate-400 leading-snug mb-2">
          Share your code with peers and earn credits toward course fees.
        </p>
        <Link
          href="/student/profile#referral"
          className="inline-block px-3 py-1 rounded bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 transition-colors"
        >
          View Code
        </Link>
      </div>

      {/* Bottom Logout */}
      <div className="p-3 border-t border-slate-800">
        <button
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3.5 py-2 rounded-lg text-sm font-medium text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </button>
      </div>
    </aside>
  );
}
