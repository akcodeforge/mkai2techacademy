'use client';

import React, { useState, useEffect } from 'react';
import {
  Award,
  CheckCircle2,
  Calendar,
  AlertCircle,
  Clock,
  ShieldCheck,
  Search,
  Sparkles,
  ExternalLink,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function AdminCertificatesPage() {
  const [candidates, setCandidates] = useState<any[]>([]);
  const [issuedCerts, setIssuedCerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [issuingId, setIssuingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [candRes, certRes] = await Promise.all([
        fetch('/api/admin/super/certificates/eligibility'),
        fetch('/api/admin/super/certificates'),
      ]);

      if (candRes.ok) {
        const cJson = await candRes.json();
        setCandidates(cJson.candidates || []);
      }

      if (certRes.ok) {
        const certJson = await certRes.json();
        setIssuedCerts(certJson.certificates || []);
      }
    } catch (err) {
      console.error('Error loading certificates data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleIssueCertificate = async (studentId: string, courseId: string) => {
    setIssuingId(`${studentId}_${courseId}`);
    setFeedback(null);

    try {
      const res = await fetch('/api/admin/super/certificates/issue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId,
          entityType: 'COURSE',
          entityId: courseId,
        }),
      });

      const json = await res.json();
      if (res.ok) {
        setFeedback({
          type: 'success',
          text: `Certificate ${json.certificate?.certificateNumber} issued successfully! Student has been notified.`,
        });
        loadData();
      } else {
        setFeedback({
          type: 'error',
          text: json.error || 'Failed to issue certificate.',
        });
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Network error communicating with certificate service.',
      });
    } finally {
      setIssuingId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Auditing course progress and certificate ledgers...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2.5">
          <span>Manual PDF Certificate Issuance Desk</span>
          <Award className="w-7 h-7 text-amber-400" />
        </h1>
        <p className="text-xs md:text-sm text-slate-400 mt-1">
          Super Admin verification and credential issuance desk. Eligibility policy remains an unresolved business decision pending formal academy approval; issuance is governed by Super Admin verification.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <ShieldCheck className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Section 1: Completion Verification Roster */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div>
            <h3 className="font-bold text-base text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Course Completion Verification Roster</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Advisory syllabus completion metrics. Issuance is subject to Super Admin manual verification.
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-500/20">
            {candidates.length} Enrolled Candidates
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400 font-semibold border-b border-slate-800">
              <tr>
                <th className="p-3">Student</th>
                <th className="p-3">Enrolled Course</th>
                <th className="p-3 text-center">Completed Lectures</th>
                <th className="p-3 text-center">Progress %</th>
                <th className="p-3 text-right">Action / Credential</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {candidates.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No active course enrollments found.
                  </td>
                </tr>
              ) : (
                candidates.map((cand, idx) => {
                  const key = `${cand.student.id}_${cand.course.id}`;
                  const isIssuing = issuingId === key;
                  const isEligible = cand.eligibility?.isEligible;
                  const isIssued = cand.alreadyIssued;

                  return (
                    <tr key={idx} className="hover:bg-slate-800/40 transition-colors">
                      <td className="p-3">
                        <span className="font-bold text-white block">{cand.student.name}</span>
                        <span className="text-[11px] text-slate-400">{cand.student.email}</span>
                      </td>
                      <td className="p-3 font-semibold text-slate-200">
                        {cand.course.title}
                      </td>
                      <td className="p-3 text-center font-mono">
                        {cand.eligibility.completedLectures} / {cand.eligibility.totalLectures}
                      </td>
                      <td className="p-3 text-center">
                        <span
                          className={`font-mono font-bold px-2 py-0.5 rounded text-[11px] ${
                            isEligible
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/10 text-amber-400'
                          }`}
                        >
                          {cand.eligibility.completionPercentage}%
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        {isIssued ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{cand.certificateNumber}</span>
                          </span>
                        ) : isEligible ? (
                          <button
                            type="button"
                            disabled={isIssuing}
                            onClick={() => handleIssueCertificate(cand.student.id, cand.course.id)}
                            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors disabled:opacity-50 shadow-md"
                          >
                            {isIssuing ? 'Issuing...' : 'Issue Certificate'}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500 italic">
                            Incomplete (100% req)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 2: Officially Issued Certificates Ledger */}
      <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div>
            <h3 className="font-bold text-base text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-400" />
              <span>Officially Awarded Credentials Ledger</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Historical ledger of sequential credentials issued under authority of the Academy.
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
            {issuedCerts.length} Issued
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400 font-semibold border-b border-slate-800">
              <tr>
                <th className="p-3">Certificate Number</th>
                <th className="p-3">Student Name</th>
                <th className="p-3">Programme Title</th>
                <th className="p-3">Issued Date</th>
                <th className="p-3 text-right">Verification Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {issuedCerts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No certificates have been issued yet.
                  </td>
                </tr>
              ) : (
                issuedCerts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="p-3 font-mono font-bold text-amber-400">
                      {c.certificateNumber}
                    </td>
                    <td className="p-3 font-semibold text-white">
                      {c.user?.name}
                    </td>
                    <td className="p-3 text-slate-300">
                      {c.courseOrBatchTitle}
                    </td>
                    <td className="p-3 text-slate-400 font-mono">
                      {new Date(c.issuedAt).toLocaleDateString()}
                    </td>
                    <td className="p-3 text-right">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-400 text-[11px]">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Authenticated</span>
                      </span>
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
