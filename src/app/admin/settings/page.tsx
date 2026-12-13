'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Settings, Save, RefreshCw, Lock, CheckCircle2, AlertCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function SuperAdminSettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [form, setForm] = useState({
    academyName: 'M KAI² TECH ACADEMY',
    logoUrl: '',
    admissionsEmail: '',
    supportEmail: '',
    phoneWhatsApp: '',
    officeHours: '',
    addressLine1: '',
    city: '',
    state: '',
  });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/super/settings', { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/admin/login');
        return;
      }
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error || 'Failed to load platform settings.');
        return;
      }
      const d = json?.data || {};
      setForm({
        academyName: d.academyName || 'M KAI² TECH ACADEMY',
        logoUrl: d.logoUrl || '',
        admissionsEmail: d.emails?.admissions || '',
        supportEmail: d.emails?.support || '',
        phoneWhatsApp: d.phoneWhatsApp || '',
        officeHours: d.officeHours || '',
        addressLine1: d.campusAddress?.line1 || '',
        city: d.campusAddress?.city || '',
        state: d.campusAddress?.state || '',
      });
    } catch {
      setError('Network error while loading settings.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/super/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          academyName: form.academyName,
          logoUrl: form.logoUrl,
          emails: {
            admissions: form.admissionsEmail,
            support: form.supportEmail,
          },
          phoneWhatsApp: form.phoneWhatsApp,
          officeHours: form.officeHours,
          campusAddress: {
            line1: form.addressLine1,
            city: form.city,
            state: form.state,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error || 'Failed to save platform settings.');
        return;
      }
      setSuccess('Platform settings saved to PostgreSQL.');
    } catch {
      setError('Network error while saving settings.');
    } finally {
      setSaving(false);
    }
  };

  if (forbidden) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#FAF7F0] border border-[#8A273D]/30 p-8 text-center text-[#0F1E36]">
          <Lock className="w-10 h-10 text-[#8A273D] mx-auto mb-3" />
          <h1 className="text-lg font-bold">Super Admin Access Required</h1>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8 rounded-2xl">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2.5">
              <Settings className="w-6 h-6 text-[#D4AF37]" />
              Platform Settings
            </h1>
            <p className="text-xs text-[#0F1E36]/70 mt-1">
              Database-backed academy branding, contact details, and public configuration.
            </p>
          </div>
          <button
            type="button"
            onClick={loadSettings}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-white px-4 py-2 text-xs font-semibold hover:bg-[#FAF7F0] disabled:opacity-50 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="h-64 rounded-2xl bg-white border border-[#D4AF37]/30 animate-pulse" />
        ) : (
          <form onSubmit={handleSave} className="rounded-2xl bg-white border border-[#D4AF37]/30 p-6 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold mb-1">Academy Display Name *</label>
                <input required value={form.academyName} onChange={(e) => setForm({ ...form, academyName: e.target.value })} className="w-full rounded-lg border p-2.5" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Logo URL</label>
                <input placeholder="https://... or /logo.png" value={form.logoUrl} onChange={(e) => setForm({ ...form, logoUrl: e.target.value })} className="w-full rounded-lg border p-2.5" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Admissions Email</label>
                <input type="email" value={form.admissionsEmail} onChange={(e) => setForm({ ...form, admissionsEmail: e.target.value })} className="w-full rounded-lg border p-2.5" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Support Email</label>
                <input type="email" value={form.supportEmail} onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} className="w-full rounded-lg border p-2.5" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Phone / WhatsApp</label>
                <input value={form.phoneWhatsApp} onChange={(e) => setForm({ ...form, phoneWhatsApp: e.target.value })} className="w-full rounded-lg border p-2.5" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Office Hours</label>
                <input value={form.officeHours} onChange={(e) => setForm({ ...form, officeHours: e.target.value })} className="w-full rounded-lg border p-2.5" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-semibold mb-1">Campus Address Line 1</label>
                <input value={form.addressLine1} onChange={(e) => setForm({ ...form, addressLine1: e.target.value })} className="w-full rounded-lg border p-2.5" />
              </div>
              <div>
                <label className="block font-semibold mb-1">City</label>
                <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full rounded-lg border p-2.5" />
              </div>
              <div>
                <label className="block font-semibold mb-1">State</label>
                <input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="w-full rounded-lg border p-2.5" />
              </div>
            </div>

            {error ? (
              <div className="flex items-center gap-2 text-[#8A273D] font-medium">
                <AlertCircle className="w-4 h-4" /> {error}
              </div>
            ) : null}
            {success ? (
              <div className="flex items-center gap-2 text-emerald-700 font-medium">
                <CheckCircle2 className="w-4 h-4" /> {success}
              </div>
            ) : null}

            <div className="flex justify-end pt-2">
              <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-5 py-2.5 font-semibold hover:bg-[#0F1E36]/90 disabled:opacity-50">
                <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Settings'}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
