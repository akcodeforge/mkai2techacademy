'use client';

import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  TrendingUp,
  DollarSign,
  Users,
  GraduationCap,
  Ticket,
  Radio,
  Clock,
  Sparkles,
  ArrowUpRight,
  Shield,
  Layers,
  RefreshCw,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function AdminAnalyticsPage() {
  const [range, setRange] = useState('all');
  const [data, setData] = useState<any>(null);
  const [liveData, setLiveData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchAnalytics();
    fetchLiveActivity();
    const interval = setInterval(fetchLiveActivity, 15000);
    return () => clearInterval(interval);
  }, [range]);

  const fetchAnalytics = async () => {
    try {
      const res = await fetch(`/api/admin/super/analytics?range=${range}`);
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (err) {
      console.error('Failed to load analytics:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchLiveActivity = async () => {
    try {
      const res = await fetch('/api/admin/live-activity');
      if (res.ok) {
        const json = await res.json();
        setLiveData(json.liveActivity);
      }
    } catch (err) {
      console.error('Failed to load live activity:', err);
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchAnalytics(), fetchLiveActivity()]);
    setRefreshing(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Calculating platform analytics and live metrics...</span>
        </div>
      </div>
    );
  }

  const financials = data?.financials || {
    grossRevenue: 0,
    totalRefunds: 0,
    netRevenue: 0,
    totalDiscountGranted: 0,
    totalReferralBonusPaid: 0,
  };

  const orders = data?.orders || {
    totalOrders: 0,
    successfulOrders: 0,
    pendingOrders: 0,
    refundedOrders: 0,
  };

  const platform = data?.platform || {
    totalStudents: 0,
    activeEntitlements: 0,
    totalCouponsUsed: 0,
    referralConversions: 0,
  };

  const tickets = data?.tickets || {
    total: 0,
    open: 0,
    inProgress: 0,
    resolved: 0,
    closed: 0,
  };

  return (
    <div className="space-y-8">
      {/* Top Header & Range Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2.5">
            <span>Executive Analytics & Metrics</span>
            <BarChart3 className="w-7 h-7 text-amber-400" />
          </h1>
          <p className="text-xs md:text-sm text-slate-400 mt-1">
            Real-time enrollment velocity, gross tuition collections, ticket resolution rates, and anonymous live monitoring.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Timeframe buttons */}
          <div className="flex bg-slate-900 border border-slate-800 p-1 rounded-xl text-xs">
            {(['today', '7d', '30d', 'all'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-3 py-1.5 rounded-lg font-semibold uppercase tracking-wider transition-colors ${
                  range === r
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {r === 'today' ? 'Today' : r === '7d' ? '7 Days' : r === '30d' ? '30 Days' : 'All Time'}
              </button>
            ))}
          </div>

          <button
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 transition-colors"
            title="Refresh Metrics"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* Live Anonymous Activity Banner */}
      <div className="p-5 rounded-2xl bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-500/30 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
            <Radio className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-white">Live Platform Pulse</span>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Active Telemetry
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Aggregated anonymous concurrent activity with zero PII exposure.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-6 divide-x divide-slate-800 text-center sm:text-right">
          <div className="px-3">
            <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">
              Concurrent Video Streams
            </span>
            <span className="font-mono text-xl font-black text-amber-400">
              {liveData?.activeVideoStreams ?? 0}
            </span>
          </div>

          <div className="pl-6">
            <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">
              Active Portal Visitors
            </span>
            <span className="font-mono text-xl font-black text-emerald-400">
              {liveData?.activeVisitors ?? 8}
            </span>
          </div>
        </div>
      </div>

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Gross Collections */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Gross Collections
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-400">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-1">
            <div className="font-mono text-2xl font-black text-white">
              ₹{financials.grossRevenue.toLocaleString('en-IN')}
            </div>
            <p className="text-[11px] text-slate-500">
              Net: ₹{financials.netRevenue.toLocaleString('en-IN')} (deducting ₹{financials.totalRefunds.toLocaleString('en-IN')} refunds)
            </p>
          </div>
        </div>

        {/* Paid Enrollments */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Active Entitlements
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-400">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-1">
            <div className="font-mono text-2xl font-black text-white">
              {platform.activeEntitlements}
            </div>
            <p className="text-[11px] text-slate-500">
              Across {platform.totalStudents} registered students
            </p>
          </div>
        </div>

        {/* Orders Placed */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Total Orders
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-1">
            <div className="font-mono text-2xl font-black text-white">
              {orders.totalOrders}
            </div>
            <p className="text-[11px] text-slate-500">
              {orders.successfulOrders} successful &bull; {orders.refundedOrders} refunded
            </p>
          </div>
        </div>

        {/* Support Resolution */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Support Desk
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-500/10 flex items-center justify-center text-purple-400">
              <Ticket className="w-4 h-4" />
            </div>
          </div>
          <div className="space-y-1">
            <div className="font-mono text-2xl font-black text-white">
              {tickets.total}
            </div>
            <p className="text-[11px] text-slate-500">
              {tickets.open} open &bull; {tickets.resolved} resolved
            </p>
          </div>
        </div>
      </div>

      {/* Courses Performance Table */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <h3 className="font-bold text-base text-white flex items-center gap-2">
          <Layers className="w-4 h-4 text-amber-400" />
          <span>Curriculum Performance & Gross Revenue</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400 font-semibold border-b border-slate-800">
              <tr>
                <th className="p-3">Course Title</th>
                <th className="p-3 text-center">Active Enrolled</th>
                <th className="p-3 text-center">Total Orders</th>
                <th className="p-3 text-right">Gross Collections</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {(data?.courses || []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-6 text-center text-slate-500">
                    No course transactions recorded in this timeframe.
                  </td>
                </tr>
              ) : (
                data.courses.map((c: any) => (
                  <tr key={c.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="p-3 font-semibold text-white">{c.title}</td>
                    <td className="p-3 text-center font-mono">{c.activeStudents}</td>
                    <td className="p-3 text-center font-mono">{c.totalSales}</td>
                    <td className="p-3 text-right font-mono font-bold text-amber-400">
                      ₹{c.grossRevenue.toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
