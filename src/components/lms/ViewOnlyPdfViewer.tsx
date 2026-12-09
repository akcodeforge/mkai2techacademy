'use client';

import React, { useState } from 'react';
import {
  FileText,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Shield,
  Eye,
} from 'lucide-react';
import ReportProblemModal from './ReportProblemModal';

interface MaterialItem {
  id: string;
  title: string;
  fileKey: string;
  fileSizeMb: number;
}

interface ViewOnlyPdfViewerProps {
  materials: MaterialItem[];
  lectureId: string;
  lectureTitle: string;
}

export default function ViewOnlyPdfViewer({
  materials,
  lectureId,
  lectureTitle,
}: ViewOnlyPdfViewerProps) {
  const [selectedMaterial, setSelectedMaterial] = useState<MaterialItem>(materials[0]);
  const [currentPage, setCurrentPage] = useState(1);
  const totalPages = 8; // Representative slide count
  const [zoomLevel, setZoomLevel] = useState(100);
  const [showReportModal, setShowReportModal] = useState(false);

  if (!materials || materials.length === 0) {
    return (
      <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center text-slate-400">
        <FileText className="w-8 h-8 text-slate-600 mx-auto mb-2" />
        <p className="text-xs">No lecture notes or problem sheets attached to this lecture.</p>
      </div>
    );
  }

  const handleZoomIn = () => setZoomLevel((z) => Math.min(150, z + 10));
  const handleZoomOut = () => setZoomLevel((z) => Math.max(80, z - 10));

  return (
    <div
      className="space-y-4 select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Material Selector & Controls Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900 border border-slate-800 p-3.5 rounded-xl">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
          {materials.map((mat) => (
            <button
              key={mat.id}
              onClick={() => {
                setSelectedMaterial(mat);
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                selectedMaterial.id === mat.id
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'bg-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{mat.title}</span>
            </button>
          ))}
        </div>

        {/* Viewer Tools */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          {/* Zoom Controls */}
          <div className="flex items-center bg-slate-950 rounded-lg border border-slate-800 px-1 py-0.5">
            <button
              onClick={handleZoomOut}
              className="p-1 text-slate-400 hover:text-white"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono text-slate-400 px-2">{zoomLevel}%</span>
            <button
              onClick={handleZoomIn}
              className="p-1 text-slate-400 hover:text-white"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Page navigation */}
          <div className="flex items-center bg-slate-950 rounded-lg border border-slate-800 px-2 py-0.5 text-xs text-slate-400">
            <button
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="p-1 disabled:opacity-30 hover:text-white"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 font-mono text-[11px]">
              {currentPage} / {totalPages}
            </span>
            <button
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="p-1 disabled:opacity-30 hover:text-white"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Report Error Button */}
          <button
            onClick={() => setShowReportModal(true)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center gap-1.5 transition-colors"
            title="Report mistake or broken material"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Report Error</span>
          </button>
        </div>
      </div>

      {/* Security Banner: Backend Entitlement Verified */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-slate-900/60 border border-slate-800 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Backend Entitlement Verified • In-Browser View-Only Access (Direct Downloads Disabled)</span>
        </span>
        <span className="text-slate-500 text-[10px]">
          Attachment Size: {selectedMaterial.fileSizeMb} MB
        </span>
      </div>

      {/* PDF Slide Canvas (Protected Display) */}
      <div className="relative rounded-2xl bg-slate-950 border border-slate-800 p-6 md:p-10 flex flex-col items-center justify-center min-h-[460px] overflow-hidden shadow-2xl">
        <div
          className="w-full max-w-3xl bg-slate-900 border border-slate-800 rounded-xl p-8 space-y-6 text-slate-200 transition-transform duration-200"
          style={{ transform: `scale(${zoomLevel / 100})` }}
        >
          {/* Slide Header */}
          <div className="border-b border-slate-800 pb-4 flex justify-between items-center text-xs">
            <span className="font-bold text-amber-400 uppercase tracking-wider">
              M KAI² TECH ACADEMY • OFFICIAL LECTURE SLIDES
            </span>
            <span className="text-slate-500 font-mono">Page {currentPage} of {totalPages}</span>
          </div>

          {/* Slide Content Rendering */}
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-white">
              {selectedMaterial.title.replace(/\.[^/.]+$/, '')} — Section {currentPage}
            </h3>

            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2 text-xs leading-relaxed text-slate-300 font-mono">
              <p className="text-amber-300 font-bold">
                # Core Conceptual Principles: {lectureTitle}
              </p>
              <p>
                1. Modular component design principles and decoupled state abstractions.
              </p>
              <p>
                2. Memoization guarantees, dependency reference stability, and tree reconciliation.
              </p>
              <p>
                3. Verification steps, algebraic proofs, and benchmark test scenarios.
              </p>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              These reference notes are provided exclusively for registered students of M KAI² TECH ACADEMY.
              Study and review these theorems before attempting the weekly problem sets.
            </p>
          </div>

          {/* Slide Footer */}
          <div className="border-t border-slate-800 pt-3 flex justify-between text-[10px] text-slate-500">
            <span>Authoritative Academy Curriculum Notes</span>
            <span>Licensed to Registered Student Account</span>
          </div>
        </div>
      </div>

      {/* Report Modal */}
      {showReportModal && (
        <ReportProblemModal
          lectureId={lectureId}
          lectureTitle={lectureTitle}
          defaultType="COURSE"
          onClose={() => setShowReportModal(false)}
        />
      )}
    </div>
  );
}
