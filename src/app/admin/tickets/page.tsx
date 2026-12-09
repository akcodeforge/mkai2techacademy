'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  HelpCircle,
  Clock,
  CheckCircle2,
  Filter,
  Search,
  MessageSquare,
  AlertCircle,
  User,
  ChevronRight,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function AdminTicketsPage() {
  const [tickets, setTickets] = useState<any[]>([]);
  const [statusCounts, setStatusCounts] = useState<any>({ all: 0, open: 0, inProgress: 0, resolved: 0, closed: 0 });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    fetchTickets();
  }, [statusFilter, categoryFilter]);

  const fetchTickets = async () => {
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
      if (searchQuery.trim()) params.set('query', searchQuery.trim());

      const res = await fetch(`/api/admin/super/tickets?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setTickets(json.tickets || []);
        if (json.statusCounts) setStatusCounts(json.statusCounts);
      }
    } catch (err) {
      console.error('Failed to load tickets:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchTickets();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Retrieving academic and support tickets...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2.5">
          <span>Support & Doubts Management Desk</span>
          <HelpCircle className="w-7 h-7 text-amber-400" />
        </h1>
        <p className="text-xs md:text-sm text-slate-400 mt-1">
          Review, assign, and respond to student syllabus doubts, playback issues, and payment inquiries.
        </p>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        {/* Status Pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {[
            { id: 'ALL', label: `All (${statusCounts.all || 0})` },
            { id: 'OPEN', label: `Open (${statusCounts.open || 0})` },
            { id: 'IN_PROGRESS', label: `In Progress (${statusCounts.inProgress || 0})` },
            { id: 'RESOLVED', label: `Resolved (${statusCounts.resolved || 0})` },
            { id: 'CLOSED', label: `Closed (${statusCounts.closed || 0})` },
          ].map((s) => (
            <button
              key={s.id}
              onClick={() => setStatusFilter(s.id)}
              className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors ${
                statusFilter === s.id
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-md'
                  : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Search & Category row */}
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row items-center gap-3">
          <div className="relative flex-1 w-full">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by ticket #, subject, student name, or email..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full sm:w-48 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-amber-400"
          >
            <option value="ALL">All Categories</option>
            <option value="COURSE">Academic Doubts</option>
            <option value="VIDEO">Video Playback</option>
            <option value="PAYMENT">Payment & Invoices</option>
            <option value="ACCOUNT">Account Settings</option>
            <option value="OTHER">General</option>
          </select>

          <button
            type="submit"
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-colors"
          >
            Search
          </button>
        </form>
      </div>

      {/* Tickets List */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 divide-y divide-slate-800 shadow-xl overflow-hidden">
        {tickets.length === 0 ? (
          <div className="p-12 text-center text-slate-500 space-y-3">
            <MessageSquare className="w-10 h-10 text-slate-800 mx-auto" />
            <h3 className="text-sm font-bold text-white">No Tickets Found</h3>
            <p className="text-xs">No support tickets match the selected filters.</p>
          </div>
        ) : (
          tickets.map((t) => (
            <Link
              key={t.id}
              href={`/admin/tickets/${t.id}`}
              className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-850/60 transition-colors block"
            >
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-amber-400">
                    {t.ticketNumber}
                  </span>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {t.category}
                  </span>
                  <span className="text-xs text-slate-400 flex items-center gap-1">
                    <User className="w-3 h-3 text-slate-500" />
                    <span className="font-semibold text-slate-200">{t.student?.name}</span> ({t.student?.email})
                  </span>
                </div>

                <h3 className="font-bold text-sm text-white hover:text-amber-300 transition-colors">
                  {t.subject}
                </h3>

                {t.messages && t.messages.length > 0 && (
                  <p className="text-xs text-slate-400 line-clamp-1">
                    Latest: {t.messages[0].message}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                    t.status === 'OPEN'
                      ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                      : t.status === 'IN_PROGRESS'
                      ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                      : t.status === 'RESOLVED'
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}
                >
                  {t.status === 'RESOLVED' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" />
                  )}
                  <span>{t.status}</span>
                </span>
                <ChevronRight className="w-4 h-4 text-slate-600" />
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
