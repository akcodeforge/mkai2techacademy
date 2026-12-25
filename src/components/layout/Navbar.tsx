'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X, BookOpen, GraduationCap, Sparkles, User, LogIn, ArrowRight } from 'lucide-react';
import { getPostAuthDestination } from '@/lib/auth/redirects';

interface NavbarCmsProps {
  academyName?: string;
  tagline?: string;
  logoUrl?: string;
  backgroundColor?: string;
  announcementText?: string;
}

interface NavbarProps {
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    twoFactorVerified?: boolean;
  } | null;
  cms?: NavbarCmsProps;
}

export default function Navbar({ user, cms }: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname();
  const dashboardHref = getPostAuthDestination(user) || '/student/dashboard';

  const navLinks = [
    { name: 'Home', href: '/' },
    { name: 'Courses', href: '/courses' },
    { name: 'Batches', href: '/batches' },
    { name: 'Free Learning', href: '/free-learning' },
    { name: 'Our Faculty', href: '/faculty' },
    { name: 'About Us', href: '/about-us' },
    { name: 'Contact Us', href: '/contact-us' },
  ];

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  return (
    <header
      style={cms?.backgroundColor ? { backgroundColor: cms.backgroundColor } : undefined}
      className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-navy-100/70 shadow-sm transition-all"
    >
      {cms?.announcementText ? (
        <div className="bg-navy-900 text-gold-300 text-xs font-semibold text-center py-1.5 px-4">
          {cms.announcementText}
        </div>
      ) : null}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          {/* Logo & Tagline */}
          <Link href="/" className="flex items-center gap-3 group focus:outline-none">
            <div className="w-12 h-12 rounded-xl bg-navy-900 flex items-center justify-center text-gold-400 font-extrabold text-xl shadow-md group-hover:scale-105 transition-transform">
              MK²
            </div>
            <div className="flex flex-col text-left">
              <span className="text-xl font-black text-navy-900 tracking-tight leading-none group-hover:text-burgundy-700 transition-colors">
                {cms?.academyName || 'M KAI² TECH ACADEMY'}
              </span>
              <span className="text-xs text-burgundy-800 font-medium tracking-wide mt-1 italic">
                {cms?.tagline || '“Give Us Chance To Improve Your Life”'}
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1 xl:gap-2">
            {navLinks.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.name}
                  href={link.href}
                  className={`px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${
                    active
                      ? 'text-navy-900 bg-navy-50 font-bold'
                      : 'text-gray-600 hover:text-navy-900 hover:bg-gray-50'
                  }`}
                >
                  {link.name}
                </Link>
              );
            })}
          </nav>

          {/* Desktop Right Action: Login / Sign Up or Dashboard */}
          <div className="hidden lg:flex items-center gap-3">
            {user ? (
              <Link
                href={dashboardHref}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-navy-50 text-navy-900 font-semibold text-sm hover:bg-navy-100 transition-colors border border-navy-200"
              >
                <User className="w-4 h-4 text-navy-700" />
                <span>{user.name.split(' ')[0]}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-navy-200 font-bold uppercase text-navy-800">
                  {user.role === 'SUPER_ADMIN' ? 'Admin' : user.role === 'BATCH_ADMIN' ? 'Faculty' : 'Portal'}
                </span>
              </Link>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/auth/login"
                  className="px-4 py-2 text-sm font-bold text-navy-900 hover:text-burgundy-700 transition-colors"
                >
                  Login
                </Link>
                <Link
                  href="/auth/register"
                  className="flex items-center gap-1.5 px-4 py-2 text-sm font-bold text-white bg-navy-900 hover:bg-navy-800 rounded-lg shadow-sm transition-all"
                >
                  <span>Sign Up</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Menu Button */}
          <div className="lg:hidden flex items-center">
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-gray-700 hover:text-navy-900 hover:bg-gray-100 focus:outline-none"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-gray-200 bg-white px-4 pt-3 pb-6 shadow-xl space-y-2">
          {navLinks.map((link) => (
            <Link
              key={link.name}
              href={link.href}
              onClick={() => setMobileMenuOpen(false)}
              className={`block px-3 py-2.5 rounded-lg text-base font-semibold ${
                isActive(link.href)
                  ? 'text-navy-900 bg-navy-50 font-bold'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              {link.name}
            </Link>
          ))}
          <div className="pt-4 border-t border-gray-100 flex flex-col gap-2">
            {user ? (
              <Link
                href={dashboardHref}
                onClick={() => setMobileMenuOpen(false)}
                className="w-full text-center py-2.5 rounded-lg bg-navy-900 text-white font-bold text-sm"
              >
                Go to Dashboard ({user.name.split(' ')[0]})
              </Link>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center py-2.5 rounded-lg border border-navy-200 text-navy-900 font-bold text-sm hover:bg-gray-50"
                >
                  Login
                </Link>
                <Link
                  href="/auth/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full text-center py-2.5 rounded-lg bg-navy-900 text-white font-bold text-sm hover:bg-navy-800"
                >
                  Create Student Account
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
