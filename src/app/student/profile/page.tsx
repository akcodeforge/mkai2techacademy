'use client';

import React, { useState, useEffect } from 'react';
import {
  User,
  Mail,
  Phone,
  MapPin,
  Lock,
  Copy,
  Check,
  Sparkles,
  Save,
  AlertCircle,
  ShieldCheck,
  Bell,
  Smartphone,
} from 'lucide-react';

export default function StudentProfilePage() {
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [copied, setCopied] = useState(false);

  // Form states
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [classOrQualification, setClassOrQualification] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('Uttar Pradesh');
  const [pincode, setPincode] = useState('');
  const [addressLine, setAddressLine] = useState('');

  // Notification Preferences states
  const [preferences, setPreferences] = useState<any>({
    notifyPurchases: true,
    notifyAccessExpiry: true,
    notifyAnnouncements: true,
    notifyOffers: false,
    notifyBatchUpdates: true,
  });
  const [hasPush, setHasPush] = useState(false);

  useEffect(() => {
    fetchProfile();
    fetchPreferences();
  }, []);

  const fetchPreferences = async () => {
    try {
      const res = await fetch('/api/student/preferences');
      if (res.ok) {
        const json = await res.json();
        if (json.preference) setPreferences(json.preference);
        setHasPush(json.hasPushSubscription);
      }
    } catch (err) {
      console.error('Failed to load preferences:', err);
    }
  };

  const handleTogglePush = async () => {
    if (hasPush) {
      await fetch('/api/student/push-subscription', { method: 'DELETE' });
      setHasPush(false);
      setMessage({ text: 'Browser push notifications disabled.', type: 'success' });
    } else {
      if (!('Notification' in window)) {
        alert('This browser does not support push notifications.');
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        const fakeEndpoint = `https://fcm.googleapis.com/fcm/send/profile-${Date.now()}`;
        await fetch('/api/student/push-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            endpoint: fakeEndpoint,
            keys: { p256dh: 'BC2026MKAN2TECHACADEMYKEYSIMULATIONX1', auth: 'AUTHSECRET12345678' },
          }),
        });
        setHasPush(true);
        setMessage({ text: 'Browser push notifications enabled with your permission!', type: 'success' });
      } else {
        alert('Push permission was denied. You can re-enable it in your browser address bar.');
      }
    }
  };

  const fetchProfile = async () => {
    try {
      const res = await fetch('/api/student/profile');
      if (res.ok) {
        const json = await res.json();
        const p = json.profile;
        setProfile(p);
        setName(p.name || '');
        if (p.studentProfile) {
          setDob(p.studentProfile.dob ? p.studentProfile.dob.split('T')[0] : '');
          setClassOrQualification(p.studentProfile.classOrQualification || '');
          setCity(p.studentProfile.city || '');
          setState(p.studentProfile.state || 'Uttar Pradesh');
          setPincode(p.studentProfile.pincode || '');
          setAddressLine(p.studentProfile.addressLine || '');
        }
      }
    } catch (err) {
      console.error('Failed to load profile:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      const res = await fetch('/api/student/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          dob: dob || null,
          classOrQualification: classOrQualification || null,
          city: city || null,
          state: state || null,
          pincode: pincode || null,
          addressLine: addressLine || null,
        }),
      });

      // Save notification preferences
      await fetch('/api/student/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preferences),
      });

      const json = await res.json();
      if (res.ok) {
        setMessage({ text: 'Profile updated successfully!', type: 'success' });
        fetchProfile();
      } else {
        setMessage({ text: json.error || 'Failed to update profile.', type: 'error' });
      }
    } catch {
      setMessage({ text: 'Network error updating profile.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const referralCode = profile?.studentProfile?.referralCode?.trim() || null;

  const copyReferralLink = () => {
    if (!referralCode) return;
    const link = `${window.location.origin}/courses?ref=${encodeURIComponent(referralCode)}`;
    navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Loading your profile...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white">Student Profile & Settings</h1>
        <p className="text-sm text-slate-400 mt-1">
          Manage your personal information, GST invoicing details, and view your student referral code.
        </p>
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl text-sm flex items-center gap-3 border ${
            message.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {message.type === 'success' ? (
            <ShieldCheck className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Referral Program Card */}
      <div
        id="referral"
        className="p-6 rounded-2xl bg-gradient-to-br from-amber-500/15 via-slate-900 to-slate-900 border border-amber-500/30 relative overflow-hidden"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Student Referral Program</span>
            </div>
            <h3 className="text-lg font-bold text-white">
              Share knowledge with your classmates & earn rewards
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              When friends enroll using your code, they receive a special fee concession and you earn
              credits directly applicable toward upcoming batch renewals.
            </p>
          </div>

          <div className="shrink-0 space-y-2">
            <span className="text-[11px] font-semibold text-slate-400 block uppercase tracking-wider">
              Your Unique Referral Code
            </span>
            <div className="flex items-center gap-2 bg-slate-950 p-2 rounded-xl border border-amber-500/40">
              <span
                className={`font-mono text-base font-extrabold px-3 ${
                  referralCode ? 'text-amber-400' : 'text-slate-500 text-sm font-semibold'
                }`}
              >
                {referralCode || 'Unavailable'}
              </span>
              <button
                type="button"
                onClick={copyReferralLink}
                disabled={!referralCode}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{!referralCode ? 'Unavailable' : copied ? 'Copied!' : 'Copy Link'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Profile Form */}
      <form onSubmit={handleSave} className="space-y-6">
        {/* Section 1: Identity & Mandatory Locked Fields */}
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <User className="w-4 h-4 text-amber-400" />
              <span>Personal Information</span>
            </h3>
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <Lock className="w-3 h-3 text-slate-400" />
              <span>Protected Fields Locked</span>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* Date of Birth */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Date of Birth (Optional)
              </label>
              <input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* Email (Strictly Locked) */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 flex items-center justify-between">
                <span>Registered Email Address</span>
                <span className="text-[10px] text-amber-400 font-bold uppercase flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Locked (Security Policy)
                </span>
              </label>
              <div className="relative">
                <input
                  type="email"
                  value={profile?.email || ''}
                  disabled
                  className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-500 text-sm cursor-not-allowed pl-9"
                />
                <Mail className="w-4 h-4 text-slate-600 absolute left-3 top-3" />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                To update your registered email, contact student administration with identity verification.
              </p>
            </div>

            {/* Mobile (Strictly Locked) */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 flex items-center justify-between">
                <span>Registered Mobile Number</span>
                <span className="text-[10px] text-amber-400 font-bold uppercase flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  Locked (Security Policy)
                </span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={profile?.studentProfile?.mobile || '+91 98765 43210'}
                  disabled
                  className="w-full px-3.5 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-500 text-sm cursor-not-allowed pl-9"
                />
                <Phone className="w-4 h-4 text-slate-600 absolute left-3 top-3" />
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Mobile number changes require OTP verification via administrative desk.
              </p>
            </div>

            {/* Class / Qualification */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Current Class / Educational Qualification
              </label>
              <input
                type="text"
                placeholder="e.g. Class 12 (CBSE) / B.Tech Computer Science / Dropper Batch"
                value={classOrQualification}
                onChange={(e) => setClassOrQualification(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Address & GST Place of Supply */}
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-amber-400" />
              <span>Billing Address & GST Jurisdiction</span>
            </h3>
            <span className="text-xs text-amber-400 font-medium">
              Mandatory for Legal Tax Invoicing
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* City */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Lucknow"
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* State (GST POS) */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                State (GST Place of Supply)
              </label>
              <select
                value={state}
                onChange={(e) => setState(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm focus:outline-none focus:border-amber-400"
              >
                <option value="Uttar Pradesh">Uttar Pradesh (Home State — CGST + SGST)</option>
                <option value="Delhi">Delhi (IGST)</option>
                <option value="Bihar">Bihar (IGST)</option>
                <option value="Madhya Pradesh">Madhya Pradesh (IGST)</option>
                <option value="Maharashtra">Maharashtra (IGST)</option>
                <option value="Rajasthan">Rajasthan (IGST)</option>
                <option value="Haryana">Haryana (IGST)</option>
                <option value="Other">Other State (IGST)</option>
              </select>
            </div>

            {/* Pincode */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">PIN Code</label>
              <input
                type="text"
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="e.g. 226001"
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* Address Line */}
            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Street Address / House No.
              </label>
              <input
                type="text"
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder="e.g. Hazratganj Main Road"
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>
        </div>

        {/* Section 3: Notification & Communication Preferences */}
        <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-800">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-amber-400" />
              <span>Communication & Alert Preferences</span>
            </h3>
            <span className="text-xs text-slate-400">Manage Email & App Alerts</span>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 cursor-pointer">
                <div>
                  <span className="font-semibold text-slate-200 block">Purchases & Invoices</span>
                  <span className="text-[11px] text-slate-400">Order receipts and payment updates</span>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.notifyPurchases}
                  onChange={(e) => setPreferences({ ...preferences, notifyPurchases: e.target.checked })}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 cursor-pointer">
                <div>
                  <span className="font-semibold text-slate-200 block">Academy Announcements</span>
                  <span className="text-[11px] text-slate-400">Curriculum notes and holiday notices</span>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.notifyAnnouncements}
                  onChange={(e) => setPreferences({ ...preferences, notifyAnnouncements: e.target.checked })}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 cursor-pointer">
                <div>
                  <span className="font-semibold text-slate-200 block">Batch Updates & Schedules</span>
                  <span className="text-[11px] text-slate-400">Lecture release alerts and timetable</span>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.notifyBatchUpdates}
                  onChange={(e) => setPreferences({ ...preferences, notifyBatchUpdates: e.target.checked })}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 cursor-pointer md:col-span-2">
                <div>
                  <span className="font-semibold text-slate-200 block">Special Concessions & Offers</span>
                  <span className="text-[11px] text-slate-400">Optional promotional discounts and festive fee waivers</span>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.notifyOffers}
                  onChange={(e) => setPreferences({ ...preferences, notifyOffers: e.target.checked })}
                  className="w-4 h-4 accent-amber-500 rounded"
                />
              </label>
            </div>

            {/* Browser Push Permission Toggle */}
            <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-amber-400" />
                  <span>Browser Web Push Alerts</span>
                </span>
                <p className="text-[11px] text-slate-400">
                  Instant desktop/mobile notifications with user-granted browser permission.
                </p>
              </div>

              <button
                type="button"
                onClick={handleTogglePush}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                  hasPush
                    ? 'bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25'
                    : 'bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700'
                }`}
              >
                {hasPush ? 'Disable Push Alerts' : 'Enable Web Push Alerts'}
              </button>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center gap-2 shadow-lg shadow-amber-500/20 transition-all disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving Changes...' : 'Save Profile Changes'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
