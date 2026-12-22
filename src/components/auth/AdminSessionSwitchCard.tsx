'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface AdminSessionSwitchCardProps {
  role: string;
  adminHref: string;
}

export function AdminSessionSwitchCard({
  role,
  adminHref,
}: AdminSessionSwitchCardProps) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const roleLabel =
    role === 'SUPER_ADMIN'
      ? 'Super Admin'
      : role === 'BATCH_ADMIN'
        ? 'Batch Admin'
        : role;

  async function handleSignOut() {
    setSigningOut(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST' });
      if (!res.ok) {
        setError('Could not sign out. Please try again.');
        setSigningOut(false);
        return;
      }
      router.refresh();
    } catch {
      setError('Network error while signing out. Please try again.');
      setSigningOut(false);
    }
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
      <div className="mb-6">
        <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 border border-amber-200">
          Active Session: {roleLabel}
        </span>
        <h1 className="mt-4 text-2xl font-semibold text-stone-900">
          Already signed in as {roleLabel}
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          You are currently signed in with an{' '}
          <span className="font-medium text-stone-800">{role}</span> session.
          To log in as a student or switch accounts, sign out first.
        </p>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-3">
        <Link
          href={adminHref}
          className="inline-flex w-full items-center justify-center rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800"
        >
          Go to Admin Dashboard
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={signingOut}
          className="inline-flex w-full items-center justify-center rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {signingOut ? 'Signing Out...' : 'Sign Out & Continue to Login'}
        </button>
      </div>
    </div>
  );
}
