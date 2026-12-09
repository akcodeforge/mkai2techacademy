'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

function CheckoutRedirectContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const courseId = searchParams.get('courseId');
    const batchId = searchParams.get('batchId');

    async function resolveRedirect() {
      try {
        if (courseId) {
          const res = await fetch(`/api/public/courses?id=${courseId}`);
          const data = await res.json();
          const course = data.courses?.[0];
          if (course?.slug) {
            router.replace(`/checkout/course/${course.slug}`);
            return;
          }
        }

        if (batchId) {
          const res = await fetch(`/api/public/batches?id=${batchId}`);
          const data = await res.json();
          const batch = data.batches?.[0];
          if (batch?.slug) {
            router.replace(`/checkout/batch/${batch.slug}`);
            return;
          }
        }

        setError('No product selected for checkout. Please select a course or batch.');
      } catch (err: any) {
        setError('Failed to resolve checkout product.');
      }
    }

    resolveRedirect();
  }, [searchParams, router]);

  if (error) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 bg-amber-500/10 text-amber-500 rounded-full flex items-center justify-center mx-auto text-xl font-bold">
            !
          </div>
          <h2 className="text-lg font-bold">Checkout Product Not Found</h2>
          <p className="text-sm text-slate-400">{error}</p>
          <div className="flex gap-3 justify-center pt-2">
            <Link
              href="/courses"
              className="bg-amber-500 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs hover:bg-amber-400 transition"
            >
              Browse Courses
            </Link>
            <Link
              href="/batches"
              className="bg-slate-800 text-white font-bold px-4 py-2 rounded-xl text-xs hover:bg-slate-700 transition"
            >
              Browse Batches
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
      <div className="text-center space-y-3">
        <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-slate-400">Loading checkout...</p>
      </div>
    </div>
  );
}

export default function CheckoutRedirectPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
          <div className="text-center space-y-3">
            <div className="w-8 h-8 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-400">Preparing checkout...</p>
          </div>
        </div>
      }
    >
      <CheckoutRedirectContent />
    </Suspense>
  );
}
