'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Users, Search, RefreshCw, Lock, ChevronLeft, ChevronRight, Eye, FileDown } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function SuperAdminStudentsPage() {
  const router = useRouter();
  const [students, setStudents] = useState<any[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [courses, setCourses] = useState<Array<{ id: string; title: string }>>([]);
  const [batches, setBatches] = useState<Array<{ id: string; name: string }>>([]);

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [courseId, setCourseId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 25;

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const fetchStudents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (q.trim()) params.set('q', q.trim());
      if (status) params.set('status', status);
      if (courseId) params.set('courseId', courseId);
      if (batchId) params.set('batchId', batchId);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await fetch(`/api/admin/super/students?${params.toString()}`, { cache: 'no-store' });
      if (res.status === 401) {
        router.replace('/admin/login');
        return;
      }
      if (res.status === 403) {
        setForbidden(true);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to load students.');
        return;
      }
      setStudents(Array.isArray(data.students) ? data.students : []);
      setTotalCount(Number(data.totalCount || 0));
      if (Array.isArray(data.courses)) setCourses(data.courses);
      if (Array.isArray(data.batches)) setBatches(data.batches);
    } catch {
      setError('Network error while loading students.');
    } finally {
      setLoading(false);
    }
  }, [q, status, courseId, batchId, dateFrom, dateTo, offset, router]);

  useEffect(() => {
    fetchStudents();
  }, [fetchStudents]);

  const handleExportPdf = async () => {
    if (exporting) return;
    setExporting(true);
    setError(null);
    try {
      const params = new URLSearchParams({ export: 'all' });
      if (q.trim()) params.set('q', q.trim());
      if (status) params.set('status', status);
      if (courseId) params.set('courseId', courseId);
      if (batchId) params.set('batchId', batchId);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await fetch(`/api/admin/super/students?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to export students.');
        return;
      }
      const list = Array.isArray(data.students) ? data.students : [];
      if (list.length === 0) {
        setError('No matching students to export.');
        return;
      }

      const win = window.open('', '_blank', 'width=960,height=720');
      if (!win) {
        setError('Popup blocked. Please allow popups to export PDF.');
        return;
      }
      const rowsHtml = list
        .map(
          (s: any, idx: number) => `
          <tr>
            <td>${idx + 1}</td>
            <td>${String(s.name || '').replace(/</g, '&lt;')}</td>
            <td>${String(s.email || '').replace(/</g, '&lt;')}</td>
            <td>${String(s.studentProfile?.mobile || '—').replace(/</g, '&lt;')}</td>
            <td>${new Date(s.createdAt).toLocaleDateString()}</td>
            <td>${s.isActive ? 'Active' : 'Inactive'}</td>
            <td>${s._count?.entitlements ?? 0}</td>
          </tr>`
        )
        .join('');

      win.document.write(`<!DOCTYPE html>
<html>
<head>
  <title>M KAI² TECH ACADEMY — Student Directory</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0F1E36; margin: 24px; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    .meta { font-size: 11px; color: #555; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #ddd; padding: 6px 8px; text-align: left; }
    th { background: #0F1E36; color: #FAF7F0; }
    @page { margin: 16mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); } }
  </style>
</head>
<body>
  <h1>M KAI² TECH ACADEMY — Student Directory</h1>
  <div class="meta">Generated: ${new Date().toLocaleString()} • Total Exported: ${list.length}</div>
  <table>
    <thead>
      <tr><th>#</th><th>Name</th><th>Email</th><th>Phone</th><th>Registered</th><th>Status</th><th>Enrolments</th></tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</body>
</html>`);
      win.document.close();
      win.focus();
      win.print();
    } catch {
      setError('Network error while exporting students.');
    } finally {
      setExporting(false);
    }
  };

  if (forbidden) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-[#FAF7F0] border border-[#8A273D]/30 p-8 text-center text-[#0F1E36]">
          <Lock className="w-10 h-10 text-[#8A273D] mx-auto mb-3" />
          <h1 className="text-lg font-bold">Super Admin Access Required</h1>
          <p className="text-sm text-[#0F1E36]/75 mt-2">
            Global Student Management is restricted to Super Administrators.
          </p>
        </div>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8 rounded-2xl">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2.5">
              <Users className="w-6 h-6 text-[#D4AF37]" />
              Student Management
            </h1>
            <p className="text-xs text-[#0F1E36]/70 mt-1">
              Read-only directory of registered students ({totalCount} total matching).
            </p>
          </div>
          <div className="flex gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exporting || loading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-xs font-semibold hover:bg-[#0F1E36]/90 disabled:opacity-50"
            >
              <FileDown className="w-3.5 h-3.5" />
              {exporting ? 'Exporting…' : 'Export PDF'}
            </button>
            <button
              type="button"
              onClick={fetchStudents}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-[#D4AF37]/40 bg-white px-4 py-2 text-xs font-semibold hover:bg-[#FAF7F0] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="rounded-xl bg-white border border-[#D4AF37]/30 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          <div className="sm:col-span-2 relative">
            <Search className="w-4 h-4 text-[#0F1E36]/40 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search name, email, phone, or Student ID..."
              value={q}
              onChange={(e) => {
                setOffset(0);
                setQ(e.target.value);
              }}
              className="w-full rounded-lg border border-[#0F1E36]/20 pl-9 pr-3 py-2"
            />
          </div>
          <select
            value={status}
            onChange={(e) => {
              setOffset(0);
              setStatus(e.target.value);
            }}
            className="rounded-lg border border-[#0F1E36]/20 px-3 py-2 bg-white"
          >
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select
            value={courseId}
            onChange={(e) => {
              setOffset(0);
              setCourseId(e.target.value);
            }}
            className="rounded-lg border border-[#0F1E36]/20 px-3 py-2 bg-white"
          >
            <option value="">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
          </select>
          <select
            value={batchId}
            onChange={(e) => {
              setOffset(0);
              setBatchId(e.target.value);
            }}
            className="rounded-lg border border-[#0F1E36]/20 px-3 py-2 bg-white"
          >
            <option value="">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              type="date"
              aria-label="Registered from"
              value={dateFrom}
              onChange={(e) => {
                setOffset(0);
                setDateFrom(e.target.value);
              }}
              className="w-1/2 rounded-lg border border-[#0F1E36]/20 px-2 py-2"
            />
            <input
              type="date"
              aria-label="Registered to"
              value={dateTo}
              onChange={(e) => {
                setOffset(0);
                setDateTo(e.target.value);
              }}
              className="w-1/2 rounded-lg border border-[#0F1E36]/20 px-2 py-2"
            />
          </div>
        </div>

        {/* Directory Table / Cards */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 rounded-xl bg-white border border-[#D4AF37]/20 animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-xl bg-[#8A273D]/10 border border-[#8A273D]/30 p-4 text-xs text-[#8A273D] font-medium">
            {error}
          </div>
        ) : students.length === 0 ? (
          <div className="rounded-xl bg-white border border-[#D4AF37]/30 p-10 text-center">
            <Users className="w-10 h-10 text-[#0F1E36]/30 mx-auto mb-2" />
            <p className="font-semibold text-sm">No students found</p>
            <p className="text-xs text-[#0F1E36]/60 mt-1">Try adjusting your search or filter criteria.</p>
          </div>
        ) : (
          <div className="rounded-xl bg-white border border-[#D4AF37]/30 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0F1E36] text-[#FAF7F0]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Student</th>
                  <th className="px-4 py-3 font-semibold">Phone</th>
                  <th className="px-4 py-3 font-semibold">Registered</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Enrolments</th>
                  <th className="px-4 py-3 font-semibold text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#0F1E36]/10">
                {students.map((s) => (
                  <tr key={s.id} className="hover:bg-[#FAF7F0]/60">
                    <td className="px-4 py-3">
                      <div className="font-bold text-[#0F1E36]">{s.name}</div>
                      <div className="text-[#0F1E36]/70">{s.email}</div>
                      <div className="text-[10px] font-mono text-[#0F1E36]/50">{s.id}</div>
                    </td>
                    <td className="px-4 py-3">{s.studentProfile?.mobile || '—'}</td>
                    <td className="px-4 py-3">{new Date(s.createdAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          s.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-[#8A273D]/15 text-[#8A273D]'
                        }`}
                      >
                        {s.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3">{s._count?.entitlements ?? 0}</td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/admin/students/${s.id}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-3 py-1.5 font-semibold hover:bg-[#0F1E36]/90"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#0F1E36]/70">
            Showing {students.length === 0 ? 0 : offset + 1}–{offset + students.length} of {totalCount}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={offset === 0 || loading}
              onClick={() => setOffset(Math.max(0, offset - limit))}
              className="inline-flex items-center gap-1 rounded-lg border border-[#0F1E36]/20 bg-white px-3 py-1.5 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Previous
            </button>
            <button
              type="button"
              disabled={offset + limit >= totalCount || loading}
              onClick={() => setOffset(offset + limit)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#0F1E36]/20 bg-white px-3 py-1.5 disabled:opacity-40"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
