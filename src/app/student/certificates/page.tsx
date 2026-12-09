'use client';

import React, { useState, useEffect } from 'react';
import {
  Award,
  CheckCircle2,
  Calendar,
  Download,
  Printer,
  ShieldCheck,
  FileText,
  X,
  ExternalLink,
} from 'lucide-react';

export default function StudentCertificatesPage() {
  const [certificates, setCertificates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCert, setSelectedCert] = useState<any | null>(null);

  useEffect(() => {
    fetchCertificates();
  }, []);

  const fetchCertificates = async () => {
    try {
      const res = await fetch('/api/student/certificates');
      if (res.ok) {
        const json = await res.json();
        setCertificates(json.certificates || []);
      }
    } catch (err) {
      console.error('Failed to load certificates:', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Retrieving your certificates...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2.5">
          <span>My Course Certificates</span>
          <Award className="w-7 h-7 text-amber-400" />
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Official Certificates of Completion awarded upon academic verification by the Academy Administration.
        </p>
      </div>

      {certificates.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <Award className="w-12 h-12 text-slate-700 mx-auto" />
          <h3 className="text-lg font-bold text-white">No Certificates Issued Yet</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            Certificates are officially awarded upon verified completion of enrolled courses. Keep watching and advancing through your curriculum!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {certificates.map((cert) => (
            <div
              key={cert.id}
              className="p-6 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950 border border-amber-500/30 shadow-xl space-y-4 relative overflow-hidden group hover:border-amber-400 transition-all"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <span className="font-mono text-xs font-bold text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-500/20">
                  {cert.certificateNumber}
                </span>
              </div>

              <div>
                <h3 className="text-lg font-bold text-white group-hover:text-amber-300 transition-colors">
                  {cert.courseOrBatchTitle}
                </h3>
                <p className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>Awarded: {new Date(cert.issuedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                </p>
              </div>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-1 text-[11px] text-emerald-400 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Officially Verified</span>
                </div>

                <button
                  onClick={() => setSelectedCert(cert)}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors flex items-center gap-1.5 shadow-md"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>View Certificate</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Certificate Modal / Print Preview */}
      {selectedCert && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-3xl w-full p-6 md:p-10 space-y-6 text-slate-200 relative shadow-2xl my-8">
            <button
              onClick={() => setSelectedCert(null)}
              className="absolute top-6 right-6 text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Printable Certificate Frame */}
            <div
              id="printable-certificate"
              className="bg-gradient-to-b from-amber-50/95 to-amber-100/90 text-slate-900 p-8 md:p-12 rounded-2xl border-8 border-amber-600/60 shadow-2xl text-center space-y-6 relative overflow-hidden"
            >
              {/* Corner Ornaments */}
              <div className="absolute top-3 left-3 w-8 h-8 border-t-2 border-l-2 border-amber-700" />
              <div className="absolute top-3 right-3 w-8 h-8 border-t-2 border-r-2 border-amber-700" />
              <div className="absolute bottom-3 left-3 w-8 h-8 border-b-2 border-l-2 border-amber-700" />
              <div className="absolute bottom-3 right-3 w-8 h-8 border-b-2 border-r-2 border-amber-700" />

              {/* Academy Header */}
              <div className="space-y-1">
                <span className="text-[11px] font-black uppercase tracking-widest text-amber-800">
                  Official Academic Credential
                </span>
                <h2 className="text-2xl md:text-3xl font-black text-slate-950 tracking-tight font-serif">
                  M KAI² TECH ACADEMY
                </h2>
                <p className="text-xs font-medium text-slate-700">
                  Hazratganj, Lucknow, Uttar Pradesh, India
                </p>
              </div>

              {/* Certificate Title */}
              <div className="py-2">
                <span className="text-sm font-serif italic text-slate-700 block">
                  This is proudly presented to certify that
                </span>
                <h3 className="text-xl md:text-2xl font-black text-amber-950 mt-1 uppercase tracking-wide border-b-2 border-amber-400/50 inline-block px-8 pb-1">
                  Enrolled Academy Scholar
                </h3>
              </div>

              {/* Completion Statement */}
              <p className="text-xs md:text-sm text-slate-800 max-w-lg mx-auto leading-relaxed">
                has successfully fulfilled all academic curriculum requirements and demonstrated 100% syllabus mastery in the accredited programme:
              </p>

              <div className="text-lg md:text-xl font-black text-slate-950 font-serif">
                {selectedCert.courseOrBatchTitle}
              </div>

              {/* Footer Credentials */}
              <div className="pt-6 border-t border-amber-300/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-left text-xs text-slate-800">
                <div>
                  <span className="block font-bold text-slate-900">Certificate Number:</span>
                  <span className="font-mono text-[11px] font-bold text-amber-900">{selectedCert.certificateNumber}</span>
                </div>

                <div className="text-center sm:text-right">
                  <span className="block font-bold text-slate-900">Academic Director</span>
                  <span className="text-[10px] text-slate-600 block">Chief Controller of Examinations</span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-400">
                Official document verified on academy ledger.
              </span>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-2 transition-colors"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Certificate</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-2 transition-colors shadow-lg"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
