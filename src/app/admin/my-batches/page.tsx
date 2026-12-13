'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { Layers, BookOpen, Users, RefreshCw, AlertCircle, ArrowRight } from 'lucide-react';

interface AssignedBatch {
  id: string;
  name: string;
  slug: string;
  isPublished: boolean;
  validityType: string;
  assignedAt: string;
  category?: { name: string } | null;
  _count?: {
    subjects: number;
    entitlements: number;
  };
}

export default function MyAssignedBatchesPage() {
  const [batches, setBatches] = useState<AssignedBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAssignedBatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/batch/assigned', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to load assigned batches.');
        return;
      }
      setBatches(Array.isArray(data.batches) ? data.batches : []);
    } catch {
      setError('Network error while loading assigned batches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAssignedBatches();
  }, [fetchAssignedBatches]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2.5">
            <Layers className="w-6 h-6 text-amber-400" />
            My Assigned Batches
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Manage curriculum, subjects, chapters, topics, lectures, and materials for your assigned batches.
          </p>
        </div>

        <button
          onClick={fetchAssignedBatches}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium border border-slate-700 transition-colors disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-xl bg-slate-900 border border-slate-800 animate-pulse p-5" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-xl bg-red-950/30 border border-red-800/60 p-6 flex items-start gap-3 text-red-200">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-semibold text-red-100">Unable to load assigned batches</h2>
            <p className="text-sm text-red-300 mt-1">{error}</p>
          </div>
        </div>
      ) : batches.length === 0 ? (
        <div className="rounded-xl bg-slate-900 border border-slate-800 p-10 text-center">
          <Layers className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <h2 className="text-lg font-semibold text-slate-200">No Batches Assigned</h2>
          <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">
            You do not have any batches assigned yet. Contact a Super Admin to assign batches to your account.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {batches.map((batch) => (
            <div
              key={batch.id}
              className="rounded-xl bg-slate-900 border border-slate-800 p-5 flex flex-col justify-between gap-4 hover:border-slate-700 transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                    {batch.category?.name || 'General'}
                  </span>
                  <span
                    className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                      batch.isPublished
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                    }`}
                  >
                    {batch.isPublished ? 'Published' : 'Draft'}
                  </span>
                </div>

                <h2 className="text-lg font-bold text-white mt-3 line-clamp-2">{batch.name}</h2>
                <p className="text-xs text-slate-400 font-mono mt-1 truncate">/{batch.slug}</p>

                <div className="flex items-center gap-4 mt-4 text-xs text-slate-400">
                  <span className="flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                    {batch._count?.subjects ?? 0} Subjects
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-sky-400" />
                    {batch._count?.entitlements ?? 0} Students
                  </span>
                </div>
              </div>

              <Link
                href={`/admin/batches/${batch.id}/content`}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
              >
                Manage Curriculum
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
