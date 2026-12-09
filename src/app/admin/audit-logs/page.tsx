'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldAlert,
  RefreshCw,
  Lock,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Search,
  Eye,
  X,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 50;

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|recovery|credential|apikey|api_key|privatekey|private_key|hash|otp/i;

function redactSensitiveValues(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactSensitiveValues);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveValues(v);
      }
    }
    return out;
  }
  return value;
}

function formatSafeJson(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') {
    return 'No details available.';
  }
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return JSON.stringify(redactSensitiveValues(parsed), null, 2);
  } catch {
    return typeof raw === 'string' ? raw : String(raw);
  }
}

type AuditLogRow = {
  id: string;
  adminId: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValues: unknown;
  newValues: unknown;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  admin?: {
    id: string;
    name: string | null;
    email: string;
    role: string;
  } | null;
};

export default function SuperAdminAuditLogsPage() {
  const router = useRouter();
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [actorFilter, setActorFilter] = useState('ALL');

  const [selectedLog, setSelectedLog] = useState<AuditLogRow | null>(null);

  const fetchLogs = async (targetOffset: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/super/audit-logs?limit=${PAGE_SIZE}&offset=${targetOffset}`);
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
        setError(json?.error || 'Failed to load audit logs.');
        return;
      }
      setLogs(Array.isArray(json?.logs) ? json.logs : []);
      setOffset(targetOffset);
    } catch {
      setError('Network error while loading audit logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs(0);
  }, []);

  const actionOptions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.action).filter(Boolean))).sort(),
    [logs]
  );
  const entityOptions = useMemo(
    () => Array.from(new Set(logs.map((l) => l.entityType).filter(Boolean))).sort(),
    [logs]
  );
  const actorOptions = useMemo(
    () =>
      Array.from(
        new Set(logs.map((l) => l.admin?.email || l.adminId).filter(Boolean))
      ).sort(),
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'ALL' && l.action !== actionFilter) return false;
      if (entityFilter !== 'ALL' && l.entityType !== entityFilter) return false;
      const actorKey = l.admin?.email || l.adminId;
      if (actorFilter !== 'ALL' && actorKey !== actorFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.entityType.toLowerCase().includes(q) ||
        l.entityId.toLowerCase().includes(q) ||
        (l.admin?.name || '').toLowerCase().includes(q) ||
        (l.admin?.email || '').toLowerCase().includes(q) ||
        (l.ipAddress || '').toLowerCase().includes(q)
      );
    });
  }, [logs, search, actionFilter, entityFilter, actorFilter]);

  if (forbidden) {
    return (
      <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#8A273D]/30 bg-white p-8 shadow-sm text-center">
          <Lock className="w-10 h-10 text-[#8A273D] mx-auto mb-3" />
          <h1 className="text-xl font-bold mb-2">Super Admin Access Required</h1>
          <p className="text-sm text-[#0F1E36]/70">
            Audit logs are strictly restricted to <span className="font-semibold">SUPER_ADMIN</span> accounts.
          </p>
        </div>
      </main>
    );
  }

  const hasPrev = offset > 0;
  const hasNext = logs.length === PAGE_SIZE;

  return (
    <main className="min-h-screen bg-[#FAF7F0] text-[#0F1E36] p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#D4AF37]/30 pb-5">
          <div>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A273D] hover:underline mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Super Admin Dashboard
            </Link>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0F1E36]">Immutable Audit Logs</h1>
            <p className="text-sm text-[#0F1E36]/65 mt-1">
              Read-only security and administrative event trail (50 records per page).
            </p>
          </div>
          <button
            type="button"
            onClick={() => fetchLogs(offset)}
            disabled={loading}
            className="inline-flex items-center gap-2 self-start sm:self-auto rounded-lg bg-[#0F1E36] text-[#FAF7F0] px-4 py-2 text-sm font-medium hover:bg-[#0F1E36]/90 disabled:opacity-60 transition"
          >
            <RefreshCw className={`w-4 h-4 text-[#D4AF37] ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </header>

        {/* Client-side filters */}
        <section className="rounded-xl border border-[#D4AF37]/30 bg-white p-4 shadow-sm space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#0F1E36]/45 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search current page…"
                className="w-full rounded-lg border border-[#0F1E36]/20 pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <select
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="rounded-lg border border-[#0F1E36]/20 px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="ALL">All Actions (loaded)</option>
              {actionOptions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <select
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
              className="rounded-lg border border-[#0F1E36]/20 px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="ALL">All Entities (loaded)</option>
              {entityOptions.map((ent) => (
                <option key={ent} value={ent}>
                  {ent}
                </option>
              ))}
            </select>
            <select
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
              className="rounded-lg border border-[#0F1E36]/20 px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="ALL">All Actors (loaded)</option>
              {actorOptions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>
          <p className="text-[11px] text-[#0F1E36]/60">
            Note: Search and filters apply only to the {logs.length} records currently loaded on this page (offset{' '}
            {offset}).
          </p>
        </section>

        {error ? (
          <div className="rounded-xl border border-[#8A273D]/30 bg-white p-5 text-sm text-[#8A273D]">{error}</div>
        ) : loading ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            Loading audit logs…
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white p-8 text-center text-sm text-[#0F1E36]/60">
            No audit events match the current view.
          </div>
        ) : (
          <div className="rounded-xl border border-[#D4AF37]/30 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-[#0F1E36] text-[#FAF7F0] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Entity</th>
                    <th className="px-4 py-3">IP Address</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#0F1E36]/10">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#FAF7F0]/60">
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-[#0F1E36]/80">
                        {new Date(log.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[#0F1E36]">{log.admin?.name || 'System / Admin'}</div>
                        <div className="text-xs text-[#0F1E36]/65">
                          {log.admin?.email || log.adminId} {log.admin?.role ? `(${log.admin.role})` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-[#8A273D]">{log.action}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{log.entityType}</div>
                        <div className="text-xs text-[#0F1E36]/60 break-all">{log.entityId}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#0F1E36]/75">{log.ipAddress || '—'}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#0F1E36]/20 px-3 py-1.5 text-xs font-medium text-[#0F1E36] hover:border-[#D4AF37]"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#8A273D]" />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between">
          <span className="text-xs text-[#0F1E36]/65">
            Showing {filteredLogs.length} of {logs.length} loaded records (offset {offset})
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!hasPrev || loading}
              onClick={() => fetchLogs(Math.max(0, offset - PAGE_SIZE))}
              className="inline-flex items-center gap-1 rounded-lg border border-[#0F1E36]/20 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
              Previous
            </button>
            <button
              type="button"
              disabled={!hasNext || loading}
              onClick={() => fetchLogs(offset + PAGE_SIZE)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#0F1E36]/20 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Event Details Modal */}
      {selectedLog ? (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-2xl w-full max-h-[85vh] overflow-y-auto rounded-2xl bg-white border border-[#D4AF37]/40 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-[#8A273D]" />
                <h2 className="text-lg font-bold text-[#0F1E36]">{selectedLog.action}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="text-[#0F1E36]/60 hover:text-[#0F1E36]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-[#FAF7F0] p-3 rounded-lg">
              <p>
                <strong>Actor:</strong> {selectedLog.admin?.name || 'Admin'} ({selectedLog.admin?.email || selectedLog.adminId})
              </p>
              <p>
                <strong>Role:</strong> {selectedLog.admin?.role || 'N/A'}
              </p>
              <p>
                <strong>Timestamp:</strong> {new Date(selectedLog.createdAt).toISOString()}
              </p>
              <p>
                <strong>IP Address:</strong> {selectedLog.ipAddress || 'N/A'}
              </p>
              <p className="sm:col-span-2 break-all">
                <strong>User Agent:</strong> {selectedLog.userAgent || 'N/A'}
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#0F1E36]/70">Old Values</h3>
              <pre className="rounded-lg bg-[#0F1E36] text-[#FAF7F0] p-3 text-xs overflow-x-auto whitespace-pre-wrap">
                {formatSafeJson(selectedLog.oldValues)}
              </pre>
            </div>
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#0F1E36]/70">New Values</h3>
              <pre className="rounded-lg bg-[#0F1E36] text-[#FAF7F0] p-3 text-xs overflow-x-auto whitespace-pre-wrap">
                {formatSafeJson(selectedLog.newValues)}
              </pre>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
