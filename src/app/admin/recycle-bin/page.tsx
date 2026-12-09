'use client';

import React, { useState, useEffect } from 'react';
import {
  Trash2,
  RotateCcw,
  AlertTriangle,
  Clock,
  ShieldCheck,
  ShieldAlert,
  Calendar,
  XCircle,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function AdminRecycleBinPage() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    fetchItems();
  }, []);

  const fetchItems = async () => {
    try {
      const res = await fetch('/api/admin/super/recycle-bin');
      if (res.ok) {
        const json = await res.json();
        setItems(json.items || []);
      }
    } catch (err) {
      console.error('Failed to load recycle bin:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRestore = async (id: string) => {
    setActioningId(id);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/super/recycle-bin/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recycleBinId: id }),
      });

      const json = await res.json();
      if (res.ok) {
        setFeedback({ type: 'success', text: 'Item successfully restored to active records.' });
        fetchItems();
      } else {
        setFeedback({ type: 'error', text: json.error || 'Failed to restore item.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error restoring item.' });
    } finally {
      setActioningId(null);
    }
  };

  const handlePurge = async (id: string) => {
    if (!confirm('Are you sure you want to permanently purge this item? This action is irreversible.')) {
      return;
    }

    setActioningId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/super/recycle-bin/purge?id=${id}`, {
        method: 'DELETE',
      });

      const json = await res.json();
      if (res.ok) {
        setFeedback({ type: 'success', text: 'Item permanently purged from database.' });
        fetchItems();
      } else {
        setFeedback({ type: 'error', text: json.error || 'Failed to purge item.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error purging item.' });
    } finally {
      setActioningId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Scanning soft-deleted archives and 30-day retention policies...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2.5">
          <span>Recycle Bin & 30-Day Retention Desk</span>
          <Trash2 className="w-7 h-7 text-amber-400" />
        </h1>
        <p className="text-xs md:text-sm text-slate-400 mt-1">
          Review, restore, or permanently purge soft-deleted curriculum and CMS entities.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <ShieldCheck className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Mandatory Statutory Financial Protection Notice */}
      <div className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200/90 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <span className="font-bold text-white block">Protected Financial & Legal Records Policy</span>
          <p className="leading-relaxed">
            Per statutory compliance and institutional policy, <span className="font-semibold text-rose-300">Orders, Payments, Invoices, Credit Notes, Refunds, and Active Entitlements</span> are permanently preserved and cannot be soft-deleted or purged. Soft-deleting a course or batch does not impact previous student financial records.
          </p>
        </div>
      </div>

      {/* Recycle Bin Items List */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 divide-y divide-slate-800 shadow-xl overflow-hidden">
        <div className="p-4 bg-slate-950 flex items-center justify-between text-xs text-slate-400 font-semibold border-b border-slate-800">
          <span>Archived Entities ({items.length})</span>
          <span>Automatic Purge: 30 Days From Deletion</span>
        </div>

        {items.length === 0 ? (
          <div className="p-12 text-center text-slate-500 space-y-3">
            <Trash2 className="w-10 h-10 text-slate-800 mx-auto" />
            <h3 className="text-sm font-bold text-white">Recycle Bin is Empty</h3>
            <p className="text-xs">No courses, lectures, or CMS entries are currently in the 30-day retention queue.</p>
          </div>
        ) : (
          items.map((item) => {
            const isProcessing = actioningId === item.id;
            return (
              <div
                key={item.id}
                className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-850/50 transition-colors"
              >
                <div className="space-y-1.5 max-w-xl">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-amber-400 uppercase bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      {item.entityType}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono">
                      ID: {item.entityId.slice(0, 12)}...
                    </span>
                  </div>

                  <h3 className="font-bold text-sm text-white">
                    {item.title}
                  </h3>

                  <div className="flex items-center gap-4 text-[11px] text-slate-400">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      <span>Deleted: {new Date(item.deletedAt).toLocaleDateString()}</span>
                    </span>
                    <span className="flex items-center gap-1 font-semibold text-rose-400">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{item.daysRemaining} days remaining in retention</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => handleRestore(item.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore</span>
                  </button>

                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => handlePurge(item.id)}
                    title={item.daysRemaining > 0 ? `Protected: Purge available after 30-day retention (${item.daysRemaining} days left)` : 'Permanently Purge'}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-50 ${
                      item.daysRemaining > 0
                        ? 'bg-slate-800 text-slate-500 border border-slate-700 hover:text-slate-300'
                        : 'bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300'
                    }`}
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>{item.daysRemaining > 0 ? `Locked (${item.daysRemaining}d)` : 'Purge'}</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
