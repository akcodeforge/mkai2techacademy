'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Settings,
  RefreshCw,
  Lock,
  ArrowLeft,
  AlertTriangle,
  QrCode,
  Mail,
  MapPin,
  Phone,
  Clock,
  CheckCircle2,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

type AcademyConfigData = {
  emails?: {
    admissions?: string;
    support?: string;
  };
  campusAddress?: {
    line1?: string;
    city?: string;
    state?: string;
    displayAddress?: string;
  };
  phoneWhatsApp?: {
    displayNumber?: string;
    isConfigured?: boolean;
  };
  officeHours?: {
    weekdays?: string;
    weekends?: string;
  };
  isConfirmed?: boolean;
};

export default function SuperAdminSettingsPage() {
  const router = useRouter();
  const [config, setConfig] = useState<AcademyConfigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const fetchSettings = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/super/settings');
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
        setError(json?.error || 'Failed to load academy settings.');
        return;
      }
      setConfig(json?.data ?? null);
    } catch {
      setError('Network error while loading academy settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  if (forbidden) {
    return (
      <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#8A273D]/30 bg-white p-8 shadow-sm text-center">
          <Lock className="w-10 h-10 text-[#8A273D] mx-auto mb-3" />
          <h1 className="text-xl font-bold mb-2">Super Admin Access Required</h1>
          <p className="text-sm text-[#0F1E36]/70">
            Platform settings are strictly restricted to <span className="font-semibold">SUPER_ADMIN</span> accounts.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#D4AF37]/30 pb-5">
          <div>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A273D] hover:underline mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Super Admin Dashboard
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1E36]">Platform Settings</h1>
            <p className="text-sm text-[#0F1E36]/65 mt-1">Read-only view of current academy configuration.</p>
          </div>
          <button
            type="button"
            onClick={fetchSettings}
            disabled={loading}
            className="inline-flex items-center gap-2 self-start sm:self-auto rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-sm font-medium hover:bg-[#0F1E36]/90 disabled:opacity-60 transition"
          >
            <RefreshCw className={`w-4 h-4 text-[#D4AF37] ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </header>

        {/* Persistence Warning */}
        <div className="rounded-xl border border-[#D4AF37] bg-white p-4 shadow-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#8A273D] shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm text-[#0F1E36]/85">
            These academy settings currently use in-memory configuration. They are not stored in the database, and
            updates are not durable across server restarts or deployments. Database-backed settings are planned.
          </p>
        </div>

        {/* Manual UPI Link */}
        <div className="rounded-xl border border-[#0F1E36]/15 bg-white p-4 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm">
            <QrCode className="w-5 h-5 text-[#8A273D]" />
            <span>Manual UPI configuration is managed separately from Academy Settings.</span>
          </div>
          <Link
            href="/admin/upi-payments"
            className="inline-flex items-center justify-center rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-xs font-medium hover:bg-[#0F1E36]/90 shrink-0"
          >
            Go to UPI Payments &amp; QR
          </Link>
        </div>

        {error ? (
          <div className="rounded-xl border border-[#8A273D]/30 bg-white p-5 text-sm text-[#8A273D]">{error}</div>
        ) : loading ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            Loading platform settings…
          </div>
        ) : !config ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            No configuration data available.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm space-y-2">
              <div className="flex items-center gap-2 font-semibold text-[#0F1E36]">
                <Mail className="w-4 h-4 text-[#8A273D]" />
                <h2>Contact Emails</h2>
              </div>
              <p className="text-xs text-[#0F1E36]/70">
                <strong>Admissions:</strong> {config.emails?.admissions || 'Unavailable'}
              </p>
              <p className="text-xs text-[#0F1E36]/70">
                <strong>Support:</strong> {config.emails?.support || 'Unavailable'}
              </p>
            </section>

            <section className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm space-y-2">
              <div className="flex items-center gap-2 font-semibold text-[#0F1E36]">
                <MapPin className="w-4 h-4 text-[#8A273D]" />
                <h2>Campus Address</h2>
              </div>
              <p className="text-xs text-[#0F1E36]/70">
                <strong>Line 1:</strong> {config.campusAddress?.line1 || 'Unavailable'}
              </p>
              <p className="text-xs text-[#0F1E36]/70">
                <strong>City:</strong> {config.campusAddress?.city || 'Unavailable'}
              </p>
              <p className="text-xs text-[#0F1E36]/70">
                <strong>State:</strong> {config.campusAddress?.state || 'Unavailable'}
              </p>
            </section>

            <section className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm space-y-2">
              <div className="flex items-center gap-2 font-semibold text-[#0F1E36]">
                <Phone className="w-4 h-4 text-[#8A273D]" />
                <h2>Phone &amp; WhatsApp</h2>
              </div>
              <p className="text-xs text-[#0F1E36]/70">
                <strong>Display Number:</strong> {config.phoneWhatsApp?.displayNumber || 'Unavailable'}
              </p>
              <p className="text-xs text-[#0F1E36]/70">
                <strong>Configured:</strong> {config.phoneWhatsApp?.isConfigured ? 'Yes' : 'No'}
              </p>
            </section>

            <section className="rounded-xl border border-[#D4AF37]/30 bg-white p-5 shadow-sm space-y-2">
              <div className="flex items-center gap-2 font-semibold text-[#0F1E36]">
                <Clock className="w-4 h-4 text-[#8A273D]" />
                <h2>Office Hours &amp; Confirmation</h2>
              </div>
              <p className="text-xs text-[#0F1E36]/70">
                <strong>Weekdays:</strong> {config.officeHours?.weekdays || 'Unavailable'}
              </p>
              <p className="text-xs text-[#0F1E36]/70">
                <strong>Weekends:</strong> {config.officeHours?.weekends || 'Unavailable'}
              </p>
              <p className="text-xs text-[#0F1E36]/70 flex items-center gap-1.5 pt-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#8A273D]" />
                <strong>Confirmed:</strong> {config.isConfirmed ? 'Yes' : 'No'}
              </p>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
