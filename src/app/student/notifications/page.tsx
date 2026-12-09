'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Bell,
  CheckCircle2,
  Settings,
  BellOff,
  Filter,
  ArrowRight,
  ShieldCheck,
  Smartphone,
  ExternalLink,
} from 'lucide-react';

export default function StudentNotificationsPage() {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');
  const [loading, setLoading] = useState(true);
  const [preferences, setPreferences] = useState<any>(null);
  const [hasPush, setHasPush] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [notifRes, prefRes] = await Promise.all([
        fetch('/api/student/notifications'),
        fetch('/api/student/preferences'),
      ]);

      if (notifRes.ok) {
        const notifData = await notifRes.json();
        setNotifications(notifData.notifications || []);
        setUnreadCount(notifData.unreadCount || 0);
      }

      if (prefRes.ok) {
        const prefData = await prefRes.json();
        setPreferences(prefData.preference);
        setHasPush(prefData.hasPushSubscription);
      }
    } catch (err) {
      console.error('Error loading notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsRead = async (id: string) => {
    try {
      await fetch(`/api/student/notifications/${id}/read`, { method: 'PUT' });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      console.error(err);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await fetch('/api/student/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      setStatusMsg('All notifications marked as read.');
      setTimeout(() => setStatusMsg(null), 3000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleTogglePreference = async (key: string, val: boolean) => {
    if (!preferences) return;
    const updated = { ...preferences, [key]: val };
    setPreferences(updated);
    setSavingPrefs(true);
    try {
      await fetch('/api/student/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: val }),
      });
      setStatusMsg('Notification preferences updated.');
      setTimeout(() => setStatusMsg(null), 2500);
    } catch (err) {
      console.error(err);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleTogglePush = async () => {
    if (hasPush) {
      // Unsubscribe
      await fetch('/api/student/push-subscription', { method: 'DELETE' });
      setHasPush(false);
      setStatusMsg('Browser push notifications disabled.');
    } else {
      // Request permission
      if (!('Notification' in window)) {
        alert('This browser does not support desktop notifications.');
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        // Register mock/dev web push subscription
        const fakeEndpoint = `https://fcm.googleapis.com/fcm/send/fake-${Date.now()}`;
        await fetch('/api/student/push-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: fakeEndpoint,
            keys: {
              p256dh: 'BC2026MKAN2TECHACADEMYKEYSIMULATIONX1',
              auth: 'AUTHSECRET12345678',
            },
          }),
        });
        setHasPush(true);
        setStatusMsg('Browser push notifications enabled with your permission!');
      } else {
        alert('Notification permission was denied. You can re-enable it in browser site settings.');
      }
    }
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const filteredNotifications = notifications.filter((n) => {
    if (filter === 'UNREAD') return !n.isRead;
    if (filter === 'READ') return n.isRead;
    return true;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Loading your notification center...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2">
            <span>Notification Center</span>
            <Bell className="w-6 h-6 text-amber-400" />
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Stay updated with course releases, access validity notices, announcements, and doubt ticket updates.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            onClick={handleMarkAllAsRead}
            className="px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white font-semibold text-xs flex items-center gap-2 transition-colors self-start sm:self-auto"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>Mark All as Read ({unreadCount})</span>
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <ShieldCheck className="w-4 h-4" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Grid: Notifications List on Left, Notification Preferences on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Notifications (2 Cols) */}
        <div className="lg:col-span-2 space-y-4">
          {/* Filters Bar */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs">
            <div className="flex items-center gap-1.5 text-slate-400">
              <Filter className="w-3.5 h-3.5" />
              <span>Filter:</span>
            </div>
            <div className="flex items-center gap-1.5">
              {(['ALL', 'UNREAD', 'READ'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilter(tab)}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                    filter === tab
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'UNREAD' ? `Unread (${unreadCount})` : 'Read'}
                </button>
              ))}
            </div>
          </div>

          {/* List */}
          <div className="rounded-2xl bg-slate-900 border border-slate-800 divide-y divide-slate-800 shadow-xl overflow-hidden">
            {filteredNotifications.length === 0 ? (
              <div className="p-12 text-center text-slate-400 space-y-3">
                <BellOff className="w-10 h-10 text-slate-700 mx-auto" />
                <h3 className="text-base font-bold text-white">No Notifications</h3>
                <p className="text-xs">
                  {filter === 'UNREAD' ? 'You have caught up with all updates!' : 'Your notification box is clean.'}
                </p>
              </div>
            ) : (
              filteredNotifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => !n.isRead && handleMarkAsRead(n.id)}
                  className={`p-5 transition-colors cursor-pointer ${
                    n.isRead
                      ? 'hover:bg-slate-850/50'
                      : 'bg-amber-500/5 hover:bg-amber-500/10'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">{n.title}</span>
                        {!n.isRead && (
                          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{n.message}</p>
                      {n.link && (
                        <Link
                          href={n.link}
                          className="inline-flex items-center gap-1 text-xs text-amber-400 hover:underline pt-1"
                        >
                          <span>Open link</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 shrink-0">
                      {new Date(n.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right: Notification Preferences & Web Push (1 Col) */}
        <div className="space-y-6">
          {/* Web Push Card */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5 text-white">
              <Smartphone className="w-5 h-5 text-amber-400" />
              <h3 className="font-bold text-sm">Browser Push Alerts</h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Receive instant alerts for lecture releases and ticket replies even when the tab is closed. Requires your explicit browser permission.
            </p>
            <button
              onClick={handleTogglePush}
              className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
                hasPush
                  ? 'bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md'
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>{hasPush ? 'Disable Push Notifications' : 'Enable Browser Push'}</span>
            </button>
          </div>

          {/* Category Preferences Card */}
          <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5 text-white">
              <Settings className="w-5 h-5 text-amber-400" />
              <h3 className="font-bold text-sm">Communication Preferences</h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Choose which alerts you want to receive across the platform:
            </p>

            {preferences && (
              <div className="space-y-3 pt-2 text-xs">
                <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-800/60 border border-slate-700/60 cursor-pointer">
                  <span className="text-slate-200">Purchases & Invoices</span>
                  <input
                    type="checkbox"
                    checked={preferences.notifyPurchases}
                    onChange={(e) => handleTogglePreference('notifyPurchases', e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded"
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-800/60 border border-slate-700/60 cursor-pointer">
                  <span className="text-slate-200">Academy Announcements</span>
                  <input
                    type="checkbox"
                    checked={preferences.notifyAnnouncements}
                    onChange={(e) => handleTogglePreference('notifyAnnouncements', e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded"
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-800/60 border border-slate-700/60 cursor-pointer">
                  <span className="text-slate-200">Batch Updates & Schedules</span>
                  <input
                    type="checkbox"
                    checked={preferences.notifyBatchUpdates}
                    onChange={(e) => handleTogglePreference('notifyBatchUpdates', e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded"
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-lg bg-slate-800/60 border border-slate-700/60 cursor-pointer">
                  <span className="text-slate-200">Promotional Offers & Concessions</span>
                  <input
                    type="checkbox"
                    checked={preferences.notifyOffers}
                    onChange={(e) => handleTogglePreference('notifyOffers', e.target.checked)}
                    className="w-4 h-4 accent-amber-500 rounded"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
