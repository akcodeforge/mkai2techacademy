'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { UserCheck, AlertCircle, ArrowRight } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function CompleteProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    mobile: '',
    classOrQualification: '',
    city: '',
  });

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch('/api/student/profile', { cache: 'no-store' });
        if (res.status === 401) {
          router.replace('/auth/login');
          return;
        }
        const data = await res.json().catch(() => ({}));
        const profileUser = data.profile || data.user;
        if (res.ok && profileUser) {
          if (profileUser.studentProfile?.mobile) {
            router.replace('/student/dashboard');
            return;
          }
          setForm({
            name: profileUser.name || '',
            mobile: profileUser.studentProfile?.mobile || '',
            classOrQualification: profileUser.studentProfile?.classOrQualification || '',
            city: profileUser.studentProfile?.city || '',
          });
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const name = form.name.trim();
    const rawMobile = form.mobile.trim().replace(/[\s-]/g, '');
    const digits = rawMobile.startsWith('+91')
      ? rawMobile.slice(3)
      : rawMobile.startsWith('91') && rawMobile.length === 12
      ? rawMobile.slice(2)
      : rawMobile;

    if (name.length < 2) return setError('Full Name is required (at least 2 characters).');
    if (!/^[6-9]\d{9}$/.test(digits)) {
      return setError('Please enter a valid 10-digit Indian mobile number (with or without +91).');
    }

    setSaving(true);
    try {
      const res = await fetch('/api/student/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          mobile: `+91${digits}`,
          classOrQualification: form.classOrQualification.trim() || null,
          city: form.city.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to save profile.');
        return;
      }
      router.replace('/student/dashboard');
    } catch {
      setError('Network error while saving profile.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto py-8 px-4">
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 sm:p-8 space-y-6 text-slate-100 shadow-xl">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase tracking-wider">
            <UserCheck className="w-4 h-4" /> First-Time Setup
          </div>
          <h1 className="text-2xl font-bold text-white">Complete Your Profile</h1>
          <p className="text-xs text-slate-400">
            Please confirm your name and mobile number to access your student dashboard and courses.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-200 mb-1">Full Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 text-white"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-200 mb-1">Mobile Number * (10-digit Indian)</label>
            <input
              required
              type="tel"
              placeholder="+91 9876543210"
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 text-white"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-200 mb-1">Course / Class (Optional)</label>
            <input
              placeholder="e.g. Class 12 / B.Tech CSE"
              value={form.classOrQualification}
              onChange={(e) => setForm({ ...form, classOrQualification: e.target.value })}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 text-white"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-200 mb-1">City (Optional)</label>
            <input
              placeholder="e.g. Lucknow"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 text-white"
            />
          </div>

          {error ? (
            <div className="flex items-center gap-2 text-red-400 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 px-4 transition-colors disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Continue to Dashboard'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
