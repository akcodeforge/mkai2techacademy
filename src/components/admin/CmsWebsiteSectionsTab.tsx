'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Lock,
} from 'lucide-react';
import {
  CORE_SECTION_KEYS,
  SECTION_TYPE_OPTIONS,
  isSafePublicUrl,
  slugifySectionKey,
  type SectionButton,
  type SectionContent,
  type SectionItem,
  type SectionType,
} from '@/lib/cms/sectionTypes';

interface SectionRecord {
  key: string;
  title: string;
  isPublished: boolean;
  content: SectionContent;
}

const CORE_DEFAULTS: Record<string, { label: string; group: string; title: string; content: SectionContent; note?: string }> = {
  // Global Website Settings
  global_navbar: {
    label: 'Navbar / Header',
    group: 'Global Website Settings',
    title: 'Global Navbar',
    content: { type: 'hero', order: 1, academyName: 'M KAI² TECH ACADEMY', tagline: '“Give Us Chance To Improve Your Life”', announcementText: '' },
  },
  footer: {
    label: 'Footer (shared across all public pages)',
    group: 'Global Website Settings',
    title: 'Website Footer',
    content: { type: 'rich_text', order: 2, description: 'M KAI² TECH ACADEMY — Structured Learning & Mentorship.', copyright: '© 2026 M KAI² TECH ACADEMY. All rights reserved.', contactEmail: 'support@mkai2techacademy.com' },
    note: 'Shared across all public pages.',
  },
  global_whatsapp: {
    label: 'Floating WhatsApp Button',
    group: 'Global Website Settings',
    title: 'Floating WhatsApp',
    content: { type: 'contact_info', order: 3, enabled: true, phoneNumber: '', defaultMessage: 'Hello M KAI² TECH ACADEMY, I would like to enquire about courses and admissions.', tooltip: 'Chat with Us' },
  },
  // Home
  home_hero: {
    label: 'Homepage Hero',
    group: 'Home',
    title: 'Homepage Hero',
    content: { type: 'hero', order: 10, heading: 'Empowering Next-Gen', subtitle: 'Lucknow, Uttar Pradesh • Estd. 2024', description: 'From our offline foundation in Lucknow to high-yield online coaching.', ctaLabel: 'Explore Courses', ctaHref: '/courses', imageUrl: '' },
  },
  home_why_choose_us: {
    label: 'Why Choose Us',
    group: 'Home',
    title: 'Why Choose Us',
    content: { type: 'features', order: 11, subtitle: 'Our Academic Pillars', heading: 'Why Choose M KAI² TECH ACADEMY', description: 'Our established Lucknow institute combines personal classroom dedication with digital learning.', items: [] },
  },
  home_featured_courses: {
    label: 'Featured Courses',
    group: 'Home',
    title: 'Featured Courses Section',
    content: { type: 'courses_showcase', order: 12, subtitle: 'Recommended Curriculum', heading: 'Featured Programs & Courses', description: 'Industry-aligned technical skill tracks and entrance exam programs.', ctaLabel: 'View All Courses', ctaHref: '/courses', displayLimit: 6 },
  },
  home_course_categories: {
    label: 'Course Categories',
    group: 'Home',
    title: 'Course Categories Section',
    content: { type: 'features', order: 13, subtitle: 'Specialized Learning Streams', heading: 'Browse by Course Category', description: 'Choose from our primary academic and professional tracks.', displayLimit: 6 },
  },
  home_special_offers: {
    label: 'Special Offers Carousel',
    group: 'Home',
    title: 'Special Offers Section',
    content: { type: 'cta', order: 14, displayLimit: 3 },
  },
  home_faculty: {
    label: 'Homepage Faculty',
    group: 'Home',
    title: 'Homepage Faculty Section',
    content: { type: 'faculty_showcase', order: 15, subtitle: 'Subject Matter Experts', heading: 'Meet Our Distinguished Faculty', description: 'Learn from veteran educators and industry practitioners.', displayLimit: 8 },
  },
  home_testimonials: {
    label: 'Homepage Testimonials',
    group: 'Home',
    title: 'Homepage Testimonials Section',
    content: { type: 'testimonials', order: 16, subtitle: 'Student Feedback & Reviews', heading: 'Student Testimonials', displayLimit: 24 },
  },
  home_faqs: {
    label: 'Homepage FAQs',
    group: 'Home',
    title: 'Homepage FAQs Section',
    content: { type: 'faq', order: 17, subtitle: 'Help & Information', heading: 'Frequently Asked Questions', description: 'Clear answers to common questions about admissions, LMS, and policies.' },
  },
  // About
  about_page: {
    label: 'About Page',
    group: 'About',
    title: 'About M KAI² TECH ACADEMY',
    content: { type: 'rich_text', order: 20, heading: 'About Us', intro: 'M KAI² TECH ACADEMY is dedicated to high-rigour technical and academic education.', mission: 'Empower students with structured, mentor-led learning.', vision: 'Build confident problem solvers ready for real-world challenges.' },
  },
  // Courses
  courses_page: {
    label: 'Courses Listing (/courses)',
    group: 'Courses',
    title: 'Courses Listing Page',
    content: { type: 'courses_showcase', order: 30, subtitle: 'Academy Course Directory', heading: 'Explore All Courses', description: 'Browse through individual technical and academic recorded courses.', pageSize: 6 },
  },
  course_detail_page: {
    label: 'Course Details (/courses/[slug])',
    group: 'Courses',
    title: 'Course Detail Labels',
    content: { type: 'courses_showcase', order: 31, heading: 'Course Details', description: 'Shared presentation labels for individual course detail pages.' },
  },
  // Batches
  batches_page: {
    label: 'Batches Listing (/batches)',
    group: 'Batches',
    title: 'Batches Listing Page',
    content: { type: 'batches_showcase', order: 40, subtitle: 'Cohort & Live Programs', heading: 'Explore All Batches', description: 'Join structured live and recorded cohorts led by experienced faculty.', pageSize: 6 },
  },
  batch_detail_page: {
    label: 'Batch Details (/batches/[slug])',
    group: 'Batches',
    title: 'Batch Detail Labels',
    content: { type: 'batches_showcase', order: 41, heading: 'Batch Details', description: 'Shared presentation labels for individual batch detail pages.' },
  },
  // Free Learning
  free_learning_page: {
    label: 'Free Learning (/free-learning)',
    group: 'Free Learning',
    title: 'Free Learning Page',
    content: { type: 'video', order: 50, subtitle: 'Open Access Lessons', heading: 'Free Learning Library', description: 'Preview recorded demo lessons and free study resources.', displayLimit: 50 },
  },
  // Faculty
  faculty_page: {
    label: 'Faculty Page (/faculty)',
    group: 'Faculty',
    title: 'Faculty Directory Page',
    content: { type: 'faculty_showcase', order: 60, subtitle: 'Expert Academic Mentors', heading: 'Our Distinguished Faculty', description: 'Meet the experienced educators and practitioners at M KAI² TECH ACADEMY.', displayLimit: 50 },
  },
  // Contact (canonical editor; also reused on homepage ContactLocation)
  contact_page: {
    label: 'Contact Page (shared with Home)',
    group: 'Contact',
    title: 'Contact Information',
    content: { type: 'contact_info', order: 70, heading: 'Contact Us', description: 'Reach out to our admissions and student support team.', email: 'support@mkai2techacademy.com', phone: '+91 90000 00000', address: 'India', officeHours: 'Mon–Sat, 10:00 AM – 6:00 PM IST' },
    note: 'Canonical editor — also rendered on Homepage Contact section.',
  },
  // Policies
  policy_privacy: {
    label: 'Privacy Policy',
    group: 'Policies',
    title: 'Privacy Policy',
    content: { type: 'rich_text', order: 80, heading: 'Privacy Policy', body: 'We respect your privacy and protect your personal and learning data.' },
  },
  policy_refund: {
    label: 'Refund & Cancellation',
    group: 'Policies',
    title: 'Refund & Cancellation Policy',
    content: { type: 'rich_text', order: 81, heading: 'Refund & Cancellation Policy', body: 'Refund requests are reviewed according to academy eligibility rules.' },
  },
  policy_terms: {
    label: 'Terms & Conditions',
    group: 'Policies',
    title: 'Terms & Conditions',
    content: { type: 'rich_text', order: 82, heading: 'Terms & Conditions', body: 'By enrolling in M KAI² TECH ACADEMY, you agree to abide by our academic integrity and platform terms.' },
  },
};

export default function CmsWebsiteSectionsTab() {
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>('home_hero');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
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

      const dbRows: any[] = Array.isArray(data.sections) ? data.sections : [];
      const merged: SectionRecord[] = [];
      const seen = new Set<string>();

      // Core 7 sections first
      for (const key of Object.keys(CORE_DEFAULTS)) {
        const def = CORE_DEFAULTS[key];
        const found = dbRows.find((r) => r.key === key);
        merged.push({
          key,
          title: found?.title || def.title,
          isPublished: found ? Boolean(found.isPublished) : true,
          content: { ...def.content, ...(found?.content || {}) },
        });
        seen.add(key);
      }

      // Custom sections from DB
      const custom = dbRows
        .filter((r) => !seen.has(r.key))
        .map((r) => ({
          key: r.key,
          title: r.title || r.key,
          isPublished: Boolean(r.isPublished),
          content: (r.content && typeof r.content === 'object' ? r.content : {}) as SectionContent,
        }))
        .sort((a, b) => (a.content.order ?? 999) - (b.content.order ?? 999));

      setSections([...merged, ...custom]);
    } catch {
      setError('Network error while loading website content.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSections();
  }, [loadSections]);

  const current = sections.find((s) => s.key === selectedKey) || sections[0];
  const isCore = current ? CORE_SECTION_KEYS.has(current.key) : false;
  const currentType: SectionType = current?.content?.type || 'rich_text';
  const typeMeta = SECTION_TYPE_OPTIONS.find((t) => t.value === currentType) || SECTION_TYPE_OPTIONS[0];

  const updateCurrent = (patch: Partial<SectionRecord>) => {
    if (!current) return;
    setSections((prev) => prev.map((s) => (s.key === current.key ? { ...s, ...patch } : s)));
  };

  const updateContent = (patch: Partial<SectionContent>) => {
    if (!current) return;
    updateCurrent({ content: { ...current.content, ...patch } });
  };

  const handleAddSection = () => {
    const newKey = slugifySectionKey(`section_${Date.now().toString().slice(-5)}`);
    const nextOrder = sections.reduce((max, s) => Math.max(max, Number(s.content.order) || 0), 0) + 1;
    const created: SectionRecord = {
      key: newKey,
      title: 'New Custom Section',
      isPublished: false,
      content: {
        type: 'features',
        order: nextOrder,
        heading: 'New Section Heading',
        subtitle: '',
        description: '',
        textAlign: 'left',
        layout: 'grid-3',
        buttons: [],
        items: [{ title: 'Feature 1', description: 'Describe this highlight.' }],
      },
    };
    setSections((prev) => [...prev, created]);
    setSelectedKey(newKey);
    setSuccess(null);
    setError(null);
    setPreviewMode(false);
  };

  const handleDuplicate = () => {
    if (!current) return;
    const dupKey = slugifySectionKey(`${current.key}_copy_${Date.now().toString().slice(-4)}`);
    const dup: SectionRecord = {
      key: dupKey,
      title: `${current.title} (Copy)`,
      isPublished: false,
      content: {
        ...JSON.parse(JSON.stringify(current.content)),
        order: sections.length + 1,
      },
    };
    setSections((prev) => [...prev, dup]);
    setSelectedKey(dupKey);
    setSuccess('Duplicated as draft. Update the title/key and click Save Section.');
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current || saving) return;
    setError(null);
    setSuccess(null);

    const safeKey = current.key.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,63}$/.test(safeKey)) {
      setError('Section key must be 2-64 chars (lowercase letters, numbers, hyphens, underscores).');
      return;
    }
    if (!current.title.trim()) {
      setError('Section title is required.');
      return;
    }
    if (current.content.imageUrl && !isSafePublicUrl(current.content.imageUrl)) {
      setError('Image URL must be http(s):// or a single-slash relative path.');
      return;
    }
    if (current.content.backgroundImageUrl && !isSafePublicUrl(current.content.backgroundImageUrl)) {
      setError('Background image URL must be http(s):// or a single-slash relative path.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/super/cms/sections', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: safeKey,
          title: current.title.trim(),
          content: current.content,
          isPublished: current.isPublished,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || 'Failed to save section.');
        return;
      }
      setSuccess(`${current.title} saved (${current.isPublished ? 'Published' : 'Draft'}).`);
    } catch {
      setError('Network error while saving section.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!current || isCore) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/admin/super/cms/sections?key=${encodeURIComponent(current.key)}`, {
        method: 'DELETE',
      });
      if (res.status !== 404 && !res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error || 'Failed to delete section.');
        setShowDeleteConfirm(false);
        return;
      }
      const remaining = sections.filter((s) => s.key !== current.key);
      setSections(remaining);
      setSelectedKey(remaining[0]?.key || 'home_hero');
      setShowDeleteConfirm(false);
      setSuccess('Section deleted.');
    } catch {
      setError('Network error while deleting section.');
      setShowDeleteConfirm(false);
    }
  };

  const moveOrder = (dir: -1 | 1) => {
    if (!current) return;
    const idx = sections.findIndex((s) => s.key === current.key);
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= sections.length) return;
    const copy = [...sections];
    const tmp = copy[idx];
    copy[idx] = copy[swapIdx];
    copy[swapIdx] = tmp;
    const reindexed = copy.map((s, i) => ({ ...s, content: { ...s.content, order: i + 1 } }));
    setSections(reindexed);
    setSuccess('Order updated locally. Click Save Section to persist.');
  };

  const buttons: SectionButton[] = Array.isArray(current?.content?.buttons) ? current.content.buttons : [];
  const items: SectionItem[] = Array.isArray(current?.content?.items) ? current.content.items : [];

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-[#D4AF37]/30 animate-pulse" />;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
      {/* Sidebar */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={handleAddSection}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F1E36] text-[#FAF7F0] px-4 py-2.5 text-xs font-semibold hover:bg-[#0F1E36]/90"
        >
          <Plus className="w-4 h-4 text-[#D4AF37]" /> Add Section
        </button>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search section title or key..."
          className="w-full rounded-xl border border-[#D4AF37]/30 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#0F1E36]"
        />

        <div className="space-y-1.5 max-h-[65vh] overflow-y-auto pr-1">
          {sections
            .filter((sec) => {
              const q = searchQuery.trim().toLowerCase();
              if (!q) return true;
              return sec.title.toLowerCase().includes(q) || sec.key.toLowerCase().includes(q);
            })
            .map((sec) => {
            const core = CORE_SECTION_KEYS.has(sec.key);
            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => {
                  setSelectedKey(sec.key);
                  setSuccess(null);
                  setError(null);
                  setPreviewMode(false);
                }}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs border transition-colors ${
                  selectedKey === sec.key
                    ? 'bg-[#0F1E36] text-[#FAF7F0] border-[#0F1E36]'
                    : 'bg-white text-[#0F1E36] border-[#D4AF37]/30 hover:bg-[#FAF7F0]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{sec.title}</span>
                  {core ? <Lock className="w-3 h-3 shrink-0 opacity-70" /> : null}
                </div>
                <div className="flex items-center gap-2 mt-1 text-[10px] opacity-80">
                  <span>{sec.isPublished ? 'Published' : 'Draft'}</span>
                  <span>·</span>
                  <span className="truncate">{sec.content.type || 'core'}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Editor */}
      {current ? (
        <form onSubmit={handleSave} className="lg:col-span-3 rounded-2xl bg-white border border-[#D4AF37]/30 p-6 space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4AF37]/20 pb-4">
            <div>
              <h2 className="text-base font-bold text-[#0F1E36]">{current.title}</h2>
              <p className="text-[11px] text-[#0F1E36]/60 font-mono">Key: {current.key}{isCore ? ' · Core System Section' : ''}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => moveOrder(-1)} className="rounded-lg border px-2.5 py-1.5" title="Move Up">
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => moveOrder(1)} className="rounded-lg border px-2.5 py-1.5" title="Move Down">
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setPreviewMode((p) => !p)} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-semibold">
                {previewMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {previewMode ? 'Edit' : 'Preview'}
              </button>
              <button type="button" onClick={handleDuplicate} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-semibold">
                <Copy className="w-3.5 h-3.5" /> Duplicate
              </button>
              <button type="button" onClick={loadSections} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-semibold">
                <RefreshCw className="w-3.5 h-3.5" /> Reload
              </button>
              {!isCore ? (
                <button type="button" onClick={() => setShowDeleteConfirm(true)} className="inline-flex items-center gap-1 rounded-lg border border-[#8A273D]/40 text-[#8A273D] px-3 py-1.5 font-semibold">
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              ) : null}
            </div>
          </div>

          {previewMode ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#8A273D]">
                  Preview ({current.isPublished ? 'Published' : 'Draft — not visible publicly'})
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                      previewDevice === 'desktop' ? 'bg-[#0F1E36] text-[#FAF7F0] border-[#0F1E36]' : 'bg-white text-[#0F1E36]'
                    }`}
                  >
                    Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                      previewDevice === 'mobile' ? 'bg-[#0F1E36] text-[#FAF7F0] border-[#0F1E36]' : 'bg-white text-[#0F1E36]'
                    }`}
                  >
                    Mobile
                  </button>
                </div>
              </div>
              <div
                className={`rounded-xl border border-[#D4AF37]/30 p-6 space-y-3 transition-all ${
                  previewDevice === 'mobile' ? 'max-w-sm mx-auto' : 'w-full'
                }`}
                style={{ backgroundColor: current.content.backgroundColor || '#FAF7F0' }}
              >
              {current.content.subtitle ? (
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#8A273D]">{current.content.subtitle}</p>
              ) : null}
              <h3 className="text-xl font-bold text-[#0F1E36]">{current.content.heading || current.title}</h3>
              {current.content.description ? <p className="text-xs text-[#0F1E36]/75 whitespace-pre-line">{current.content.description}</p> : null}
              {current.content.body ? <p className="text-xs text-[#0F1E36]/80 whitespace-pre-line">{current.content.body}</p> : null}
              {items.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  {items.map((it, i) => (
                    <div key={i} className="rounded-lg bg-white border p-3">
                      <p className="font-bold">{it.title || it.label || it.question || it.name || it.studentName}</p>
                      <p className="text-[#0F1E36]/70 mt-1">{it.description || it.value || it.answer || it.bio || it.review || it.caption}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              {buttons.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-2">
                  {buttons.map((b, i) => (
                    <span key={i} className="px-3 py-1.5 rounded-lg bg-[#0F1E36] text-[#FAF7F0] font-semibold">{b.label}</span>
                  ))}
                </div>
              ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Common metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Section Title *</label>
                  <input required value={current.title} onChange={(e) => updateCurrent({ title: e.target.value })} className="w-full rounded-lg border p-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Section Type</label>
                  <select
                    value={currentType}
                    onChange={(e) => updateContent({ type: e.target.value as SectionType })}
                    className="w-full rounded-lg border p-2 bg-white"
                  >
                    {SECTION_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Display Order</label>
                  <input
                    type="number"
                    value={current.content.order ?? 0}
                    onChange={(e) => updateContent({ order: Number(e.target.value) || 0 })}
                    className="w-full rounded-lg border p-2"
                  />
                </div>
              </div>

              {/* Common content fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Heading</label>
                  <input value={current.content.heading || ''} onChange={(e) => updateContent({ heading: e.target.value })} className="w-full rounded-lg border p-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Subtitle</label>
                  <input value={current.content.subtitle || ''} onChange={(e) => updateContent({ subtitle: e.target.value })} className="w-full rounded-lg border p-2" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Description</label>
                  <textarea rows={2} value={current.content.description || ''} onChange={(e) => updateContent({ description: e.target.value })} className="w-full rounded-lg border p-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Image URL</label>
                  <input placeholder="https://... or /image.png" value={current.content.imageUrl || ''} onChange={(e) => updateContent({ imageUrl: e.target.value })} className="w-full rounded-lg border p-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Background Color</label>
                  <input placeholder="#FAF7F0" value={current.content.backgroundColor || ''} onChange={(e) => updateContent({ backgroundColor: e.target.value })} className="w-full rounded-lg border p-2" />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Text Alignment</label>
                  <select value={current.content.textAlign || 'left'} onChange={(e) => updateContent({ textAlign: e.target.value as any })} className="w-full rounded-lg border p-2 bg-white">
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Layout</label>
                  <select value={current.content.layout || 'default'} onChange={(e) => updateContent({ layout: e.target.value as any })} className="w-full rounded-lg border p-2 bg-white">
                    <option value="default">Default</option>
                    <option value="grid-2">2 Columns</option>
                    <option value="grid-3">3 Columns</option>
                    <option value="centered">Centered</option>
                    <option value="split-left">Split Left</option>
                    <option value="split-right">Split Right</option>
                  </select>
                </div>
              </div>

              {/* Specialized fields */}
              {typeMeta.hasBody || current.key.startsWith('policy_') ? (
                <div>
                  <label className="block font-semibold mb-1">Body Content (Plain Text)</label>
                  <textarea rows={4} value={current.content.body || ''} onChange={(e) => updateContent({ body: e.target.value })} className="w-full rounded-lg border p-2" />
                </div>
              ) : null}

              {typeMeta.hasVideo ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Video URL</label>
                    <input value={current.content.videoUrl || ''} onChange={(e) => updateContent({ videoUrl: e.target.value })} className="w-full rounded-lg border p-2" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Thumbnail URL</label>
                    <input value={current.content.thumbnailUrl || ''} onChange={(e) => updateContent({ thumbnailUrl: e.target.value })} className="w-full rounded-lg border p-2" />
                  </div>
                </div>
              ) : null}

              {typeMeta.hasContact ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input placeholder="Email" value={current.content.email || ''} onChange={(e) => updateContent({ email: e.target.value })} className="rounded-lg border p-2" />
                  <input placeholder="Phone" value={current.content.phone || ''} onChange={(e) => updateContent({ phone: e.target.value })} className="rounded-lg border p-2" />
                  <input placeholder="Address" value={current.content.address || ''} onChange={(e) => updateContent({ address: e.target.value })} className="rounded-lg border p-2" />
                  <input placeholder="Office Hours" value={current.content.officeHours || ''} onChange={(e) => updateContent({ officeHours: e.target.value })} className="rounded-lg border p-2" />
                  {typeMeta.hasMap ? (
                    <input placeholder="Map URL" value={current.content.mapEmbedUrl || ''} onChange={(e) => updateContent({ mapEmbedUrl: e.target.value })} className="sm:col-span-2 rounded-lg border p-2" />
                  ) : null}
                </div>
              ) : null}

              {/* Multiple Buttons */}
              {typeMeta.hasButtons ? (
                <div className="space-y-2 border-t pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Buttons</span>
                    <button
                      type="button"
                      onClick={() => updateContent({ buttons: [...buttons, { label: 'Learn More', url: '/courses', style: 'primary' }] })}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
                    >
                      <Plus className="w-3 h-3" /> Add Button
                    </button>
                  </div>
                  {buttons.map((btn, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                      <input placeholder="Label" value={btn.label} onChange={(e) => {
                        const next = [...buttons];
                        next[idx] = { ...btn, label: e.target.value };
                        updateContent({ buttons: next });
                      }} className="rounded-lg border p-2" />
                      <input placeholder="/courses or https://..." value={btn.url} onChange={(e) => {
                        const next = [...buttons];
                        next[idx] = { ...btn, url: e.target.value };
                        updateContent({ buttons: next });
                      }} className="sm:col-span-2 rounded-lg border p-2" />
                      <div className="flex gap-1">
                        <select value={btn.style || 'primary'} onChange={(e) => {
                          const next = [...buttons];
                          next[idx] = { ...btn, style: e.target.value as any };
                          updateContent({ buttons: next });
                        }} className="flex-1 rounded-lg border p-2 bg-white">
                          <option value="primary">Primary</option>
                          <option value="secondary">Secondary</option>
                          <option value="outline">Outline</option>
                        </select>
                        <button type="button" onClick={() => updateContent({ buttons: buttons.filter((_, i) => i !== idx) })} className="rounded-lg border px-2 text-[#8A273D]">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Repeating Items */}
              {typeMeta.hasItems ? (
                <div className="space-y-2 border-t pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Items / Cards ({items.length})</span>
                    <button
                      type="button"
                      onClick={() => updateContent({ items: [...items, { title: '', description: '' }] })}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
                    >
                      <Plus className="w-3 h-3" /> Add Item
                    </button>
                  </div>
                  {items.map((item, idx) => (
                    <div key={idx} className="rounded-xl border border-[#D4AF37]/30 p-3 space-y-2 bg-[#FAF7F0]/40">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {typeMeta.itemMode === 'statistics' ? (
                          <>
                            <input placeholder="Label (e.g. Students)" value={item.label || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, label: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <div className="flex gap-2">
                              <input placeholder="Value (e.g. 500)" value={item.value || ''} onChange={(e) => {
                                const next = [...items]; next[idx] = { ...item, value: e.target.value }; updateContent({ items: next });
                              }} className="flex-1 rounded-lg border p-2 bg-white" />
                              <input placeholder="Suffix (+)" value={item.suffix || ''} onChange={(e) => {
                                const next = [...items]; next[idx] = { ...item, suffix: e.target.value }; updateContent({ items: next });
                              }} className="w-20 rounded-lg border p-2 bg-white" />
                            </div>
                          </>
                        ) : typeMeta.itemMode === 'faq' ? (
                          <>
                            <input placeholder="Question" value={item.question || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, question: e.target.value }; updateContent({ items: next });
                            }} className="sm:col-span-2 rounded-lg border p-2 bg-white" />
                            <textarea rows={2} placeholder="Answer" value={item.answer || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, answer: e.target.value }; updateContent({ items: next });
                            }} className="sm:col-span-2 rounded-lg border p-2 bg-white" />
                          </>
                        ) : typeMeta.itemMode === 'faculty' ? (
                          <>
                            <input placeholder="Name" value={item.name || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, name: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <input placeholder="Designation" value={item.designation || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, designation: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <input placeholder="Photo URL" value={item.imageUrl || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, imageUrl: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <input placeholder="Short Bio" value={item.bio || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, bio: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                          </>
                        ) : typeMeta.itemMode === 'testimonials' ? (
                          <>
                            <input placeholder="Student Name" value={item.studentName || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, studentName: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <input placeholder="Image URL" value={item.imageUrl || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, imageUrl: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <textarea rows={2} placeholder="Review" value={item.review || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, review: e.target.value }; updateContent({ items: next });
                            }} className="sm:col-span-2 rounded-lg border p-2 bg-white" />
                          </>
                        ) : typeMeta.itemMode === 'gallery' ? (
                          <>
                            <input placeholder="Image URL" value={item.imageUrl || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, imageUrl: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <input placeholder="Caption" value={item.caption || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, caption: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                          </>
                        ) : (
                          <>
                            <input placeholder="Item Title" value={item.title || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, title: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <input placeholder="Badge (optional)" value={item.badge || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, badge: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <input placeholder="Image URL (optional)" value={item.imageUrl || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, imageUrl: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <input placeholder="Link (optional)" value={item.link || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, link: e.target.value }; updateContent({ items: next });
                            }} className="rounded-lg border p-2 bg-white" />
                            <textarea rows={2} placeholder="Description" value={item.description || ''} onChange={(e) => {
                              const next = [...items]; next[idx] = { ...item, description: e.target.value }; updateContent({ items: next });
                            }} className="sm:col-span-2 rounded-lg border p-2 bg-white" />
                          </>
                        )}
                      </div>
                      <div className="flex justify-end">
                        <button type="button" onClick={() => updateContent({ items: items.filter((_, i) => i !== idx) })} className="text-[11px] font-semibold text-[#8A273D] hover:underline">
                          Remove Item
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              <label className="flex items-center gap-2 font-semibold pt-2">
                <input
                  type="checkbox"
                  checked={Boolean(current.isPublished)}
                  onChange={(e) => updateCurrent({ isPublished: e.target.checked })}
                />
                <span>Published (visible on public website)</span>
              </label>
            </div>
          )}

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
      ) : null}

      {showDeleteConfirm && current ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-2xl bg-white border border-[#8A273D]/40 p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-[#8A273D]">Delete Section?</h3>
            <p className="text-xs text-[#0F1E36]/80">
              Are you sure you want to delete <strong>{current.title}</strong> (<code>{current.key}</code>)? This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowDeleteConfirm(false)} className="rounded-lg border px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button type="button" onClick={handleDelete} className="rounded-lg bg-[#8A273D] text-white px-4 py-2 text-xs font-semibold">
                Delete Section
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
