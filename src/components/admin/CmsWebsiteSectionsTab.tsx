'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Save, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';

interface SectionDef {
  key: string;
  label: string;
  defaultTitle: string;
  defaultContent: Record<string, string>;
}

const SECTION_DEFS: SectionDef[] = [
  {
    key: 'home_hero',
    label: 'Homepage Hero',
    defaultTitle: 'Homepage Hero',
    defaultContent: {
      heading: 'Master Your Academic & Tech Future',
      subtitle: 'M KAI² TECH ACADEMY',
      description: 'Structured courses, live cohorts, and mentorship designed for real mastery.',
      ctaLabel: 'Explore Courses',
      ctaHref: '/courses',
      imageUrl: '',
    },
  },
  {
    key: 'about_page',
    label: 'About Page',
    defaultTitle: 'About M KAI² TECH ACADEMY',
    defaultContent: {
      heading: 'About Us',
      intro: 'M KAI² TECH ACADEMY is dedicated to high-rigour technical and academic education.',
      mission: 'Empower students with structured, mentor-led learning.',
      vision: 'Build confident problem solvers ready for real-world challenges.',
    },
  },
  {
    key: 'contact_page',
    label: 'Contact Page',
    defaultTitle: 'Contact Information',
    defaultContent: {
      heading: 'Contact Us',
      description: 'Reach out to our admissions and student support team.',
      email: 'support@mkai2techacademy.com',
      phone: '+91 90000 00000',
      address: 'India',
      officeHours: 'Mon–Sat, 10:00 AM – 6:00 PM IST',
    },
  },
  {
    key: 'footer',
    label: 'Footer',
    defaultTitle: 'Website Footer',
    defaultContent: {
      description: 'M KAI² TECH ACADEMY — Structured Learning & Mentorship.',
      copyright: '© 2026 M KAI² TECH ACADEMY. All rights reserved.',
      contactEmail: 'support@mkai2techacademy.com',
      socialYouTube: '',
      socialInstagram: '',
    },
  },
  {
    key: 'policy_privacy',
    label: 'Privacy Policy',
    defaultTitle: 'Privacy Policy',
    defaultContent: {
      heading: 'Privacy Policy',
      body: 'We respect your privacy and protect your personal and learning data.',
    },
  },
  {
    key: 'policy_refund',
    label: 'Refund Policy',
    defaultTitle: 'Refund & Cancellation Policy',
    defaultContent: {
      heading: 'Refund & Cancellation Policy',
      body: 'Refund requests are reviewed according to academy eligibility rules.',
    },
  },
  {
    key: 'policy_terms',
    label: 'Terms & Conditions',
    defaultTitle: 'Terms & Conditions',
    defaultContent: {
      heading: 'Terms & Conditions',
      body: 'By enrolling in M KAI² TECH ACADEMY, you agree to abide by our academic integrity and platform terms.',
    },
  },
];

export default function CmsWebsiteSectionsTab() {
  const [selectedKey, setSelectedKey] = useState<string>('home_hero');
  const [sectionsMap, setSectionsMap] = useState<Record<string, { title: string; content: Record<string, string>; isPublished: boolean }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSections = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/super/cms/sections', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to load website content sections.');
        return;
      }
      const next: Record<string, { title: string; content: Record<string, string>; isPublished: boolean }> = {};
      for (const def of SECTION_DEFS) {
        const found = Array.isArray(data.sections) ? data.sections.find((s: any) => s.key === def.key) : null;
        next[def.key] = {
          title: found?.title || def.defaultTitle,
          content: { ...def.defaultContent, ...(found?.content || {}) },
          isPublished: found ? Boolean(found.isPublished) : true,
        };
      }
      setSectionsMap(next);
    } catch {
      setError('Network error while loading website content.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSections();
  }, [loadSections]);

  const currentDef = SECTION_DEFS.find((d) => d.key === selectedKey) || SECTION_DEFS[0];
  const current = sectionsMap[selectedKey] || {
    title: currentDef.defaultTitle,
    content: currentDef.defaultContent,
    isPublished: true,
  };

  const updateField = (field: string, value: string) => {
    setSectionsMap((prev) => ({
      ...prev,
      [selectedKey]: {
        ...current,
        content: { ...current.content, [field]: value },
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch('/api/admin/super/cms/sections', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: selectedKey,
          title: current.title,
          content: current.content,
          isPublished: current.isPublished,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to save section.');
        return;
      }
      setSuccess(`${currentDef.label} saved (${current.isPublished ? 'Published' : 'Unpublished'}).`);
    } catch {
      setError('Network error while saving section.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-48 rounded-2xl bg-white border border-[#D4AF37]/30 animate-pulse" />;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
      <div className="space-y-1.5">
        {SECTION_DEFS.map((def) => (
          <button
            key={def.key}
            type="button"
            onClick={() => {
              setSelectedKey(def.key);
              setSuccess(null);
              setError(null);
            }}
            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
              selectedKey === def.key
                ? 'bg-[#0F1E36] text-[#FAF7F0] border-[#0F1E36]'
                : 'bg-white text-[#0F1E36] border-[#D4AF37]/30 hover:bg-[#FAF7F0]'
            }`}
          >
            {def.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSave} className="lg:col-span-3 rounded-2xl bg-white border border-[#D4AF37]/30 p-6 space-y-4 text-xs">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">{currentDef.label}</h2>
          <button type="button" onClick={loadSections} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold">
            <RefreshCw className="w-3.5 h-3.5" /> Reload
          </button>
        </div>

        {Object.keys(currentDef.defaultContent).map((fieldKey) => {
          const isLong = fieldKey === 'description' || fieldKey === 'body' || fieldKey === 'intro' || fieldKey === 'mission' || fieldKey === 'vision';
          return (
            <div key={fieldKey}>
              <label className="block font-semibold mb-1 capitalize">{fieldKey.replace(/([A-Z])/g, ' $1')}</label>
              {isLong ? (
                <textarea
                  rows={3}
                  value={current.content[fieldKey] ?? ''}
                  onChange={(e) => updateField(fieldKey, e.target.value)}
                  className="w-full rounded-lg border p-2.5"
                />
              ) : (
                <input
                  value={current.content[fieldKey] ?? ''}
                  onChange={(e) => updateField(fieldKey, e.target.value)}
                  className="w-full rounded-lg border p-2.5"
                />
              )}
            </div>
          );
        })}

        <label className="flex items-center gap-2 font-semibold pt-1">
          <input
            type="checkbox"
            checked={Boolean(current.isPublished)}
            onChange={(e) =>
              setSectionsMap((prev) => ({
                ...prev,
                [selectedKey]: { ...current, isPublished: e.target.checked },
              }))
            }
          />
          <span>Published (visible on public website)</span>
        </label>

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
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Section'}
          </button>
        </div>
      </form>
    </div>
  );
}
