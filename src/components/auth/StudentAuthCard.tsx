'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Sparkles, CheckCircle2, ArrowRight, AlertCircle, BookOpen } from 'lucide-react';

interface StudentAuthCardProps {
  mode: 'register' | 'login';
  error?: string;
}

export default function StudentAuthCard({ mode, error }: StudentAuthCardProps) {
  const isRegister = mode === 'register';

  return (
    <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl shadow-xl border border-navy-100 overflow-hidden">
      {/* Left Brand & Value Panel */}
      <div className="lg:col-span-5 bg-navy-900 text-cream-50 p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-gold-500/10 blur-2xl pointer-events-none" />
        <div className="absolute -bottom-16 -left-16 w-48 h-48 rounded-full bg-burgundy-700/20 blur-2xl pointer-events-none" />

        <div className="relative z-10 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/10 border border-gold-400/30 flex items-center justify-center text-gold-400 font-extrabold text-lg">
              MK²
            </div>
            <div>
              <p className="text-sm font-black tracking-tight text-white">M KAI² TECH ACADEMY</p>
              <p className="text-[11px] text-gold-300 italic">“Give Us Chance To Improve Your Life”</p>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gold-500/15 border border-gold-400/30 text-gold-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              {isRegister ? 'Student Registration' : 'Student Portal Access'}
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white leading-tight">
              {isRegister
                ? 'Start your structured learning journey today.'
                : 'Welcome back to your learning portal.'}
            </h1>
            <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
              Access expert-led batches for JEE, NEET, Web Development, and Graphic Designing with verified progress tracking.
            </p>
          </div>

          <ul className="space-y-3 pt-2 text-xs sm:text-sm text-gray-200">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
              <span>Instant access to Free Learning lectures &amp; study notes</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
              <span>Enroll in live &amp; recorded batches with GST-compliant invoices</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0 mt-0.5" />
              <span>Single-session protected LMS &amp; official certificates</span>
            </li>
          </ul>
        </div>

        <div className="relative z-10 pt-8 mt-8 border-t border-navy-800 flex items-center gap-2 text-xs text-gray-400">
          <ShieldCheck className="w-4 h-4 text-gold-400 shrink-0" />
          <span>Protected by Google OAuth 2.0 &amp; encrypted session tokens</span>
        </div>
      </div>

      {/* Right Action Panel */}
      <div className="lg:col-span-7 p-8 sm:p-12 flex flex-col justify-center">
        <div className="max-w-md mx-auto w-full space-y-6">
          <div className="space-y-2">
            <h2 className="text-2xl font-extrabold text-navy-900">
              {isRegister ? 'Create your student account' : 'Sign in to your account'}
            </h2>
            <p className="text-sm text-gray-600">
              {isRegister
                ? 'Use your Google account to register securely in seconds. No separate password required.'
                : 'Sign in with your registered Google account to continue to your Student Dashboard.'}
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-burgundy-50 border border-burgundy-200 flex items-start gap-2.5 text-xs text-burgundy-900">
              <AlertCircle className="w-4 h-4 text-burgundy-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Authentication could not be completed</p>
                <p className="text-burgundy-800 mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {/* Google OAuth CTA */}
          <a
            href="/api/auth/google/signin"
            className="w-full flex items-center justify-center gap-3 px-6 py-3.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold text-sm shadow-md hover:shadow-lg transition-all group"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5.04c1.9 0 3.51.66 4.85 1.94l3.6-3.6C18.27 1.35 15.39 0 12 0 7.31 0 3.26 2.69 1.29 6.61l4.2 3.26C6.48 6.91 9.02 5.04 12 5.04z"
              />
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.87 3c2.26-2.09 3.55-5.17 3.55-8.82z"
              />
              <path
                fill="#FBBC05"
                d="M5.49 14.13c-.24-.73-.38-1.5-.38-2.3s.14-1.57.38-2.3L1.29 6.27C.47 7.91 0 9.75 0 11.83s.47 3.92 1.29 5.56l4.2-3.26z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.87-3c-1.08.72-2.45 1.16-4.06 1.16-2.98 0-5.52-1.87-6.51-4.83l-4.2 3.26C3.26 21.31 7.31 24 12 24z"
              />
            </svg>
            <span>{isRegister ? 'Sign Up with Google' : 'Continue with Google'}</span>
            <ArrowRight className="w-4 h-4 text-gold-400 group-hover:translate-x-0.5 transition-transform" />
          </a>

          <div className="p-4 rounded-xl bg-cream-100 border border-cream-300 text-xs text-navy-800 space-y-1.5">
            <div className="flex items-center gap-2 font-bold text-navy-900">
              <BookOpen className="w-4 h-4 text-burgundy-700 shrink-0" />
              <span>What happens next?</span>
            </div>
            <p className="text-gray-600 leading-relaxed">
              {isRegister
                ? 'After verifying your Gmail account, your student profile and referral code are created automatically, and you will be redirected to your Student Dashboard.'
                : 'Existing students are signed directly into their dashboard without creating duplicate accounts.'}
            </p>
          </div>

          <p className="text-[11px] text-gray-500 leading-relaxed text-center">
            By continuing, you agree to M KAI² TECH ACADEMY&apos;s{' '}
            <Link href="/policies/terms" className="text-navy-900 font-semibold underline hover:text-burgundy-700">
              Terms &amp; Conditions
            </Link>{' '}
            and{' '}
            <Link href="/policies/privacy" className="text-navy-900 font-semibold underline hover:text-burgundy-700">
              Privacy Policy
            </Link>
            .
          </p>

          <div className="pt-4 border-t border-gray-100 text-center text-xs text-gray-600">
            {isRegister ? (
              <>
                Already have an account?{' '}
                <Link href="/auth/login" className="font-bold text-navy-900 hover:text-burgundy-700 underline">
                  Sign in here
                </Link>
              </>
            ) : (
              <>
                New to M KAI² TECH ACADEMY?{' '}
                <Link href="/auth/register" className="font-bold text-navy-900 hover:text-burgundy-700 underline">
                  Create a student account
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
