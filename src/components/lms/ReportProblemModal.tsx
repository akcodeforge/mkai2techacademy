'use client';

import React, { useState } from 'react';
import { AlertTriangle, X, CheckCircle, Send } from 'lucide-react';

interface ReportProblemModalProps {
  lectureId: string;
  lectureTitle: string;
  onClose: () => void;
  defaultType?: 'VIDEO' | 'COURSE';
}

export default function ReportProblemModal({
  lectureId,
  lectureTitle,
  onClose,
  defaultType = 'VIDEO',
}: ReportProblemModalProps) {
  const [problemType, setProblemType] = useState<'VIDEO' | 'COURSE'>(defaultType);
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 10) return;
    setSubmitting(true);
    setError(null);

    const subject =
      problemType === 'VIDEO'
        ? `Playback Issue in Lecture: ${lectureTitle}`
        : `Material Error in Lecture: ${lectureTitle}`;

    try {
      const res = await fetch('/api/student/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: problemType,
          subject,
          message: description,
          lectureId,
        }),
      });

      if (res.ok) {
        setSuccess(true);
        setTimeout(() => {
          onClose();
        }, 2000);
      } else {
        const json = await res.json();
        setError(json.error || 'Failed to submit problem report.');
      }
    } catch {
      setError('Network error submitting report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-4 text-slate-200 relative shadow-2xl">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 text-amber-400">
          <AlertTriangle className="w-6 h-6" />
          <h2 className="text-lg font-bold text-white">Report Problem in Lecture</h2>
        </div>

        <p className="text-xs text-slate-400">
          Lecture: <span className="text-slate-200 font-semibold">{lectureTitle}</span>
        </p>

        {success ? (
          <div className="p-6 text-center space-y-2">
            <CheckCircle className="w-10 h-10 text-emerald-400 mx-auto" />
            <h3 className="text-sm font-bold text-white">Report Received</h3>
            <p className="text-xs text-slate-400">
              Our academic and technical team has been notified. Thank you for helping us improve curriculum quality!
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Issue Type
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setProblemType('VIDEO')}
                  className={`p-3 rounded-xl border text-xs font-semibold text-left transition-all ${
                    problemType === 'VIDEO'
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="block font-bold">Video Issue</span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Buffering, audio sync, cut off
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setProblemType('COURSE')}
                  className={`p-3 rounded-xl border text-xs font-semibold text-left transition-all ${
                    problemType === 'COURSE'
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                      : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  <span className="block font-bold">Material Error</span>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Typo, wrong question, formula error
                  </span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Description of the Issue (Minimum 10 characters)
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                rows={3}
                placeholder="Describe what occurred, including the timestamp if applicable (e.g. at 14:20 audio skips)..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-xs focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || description.trim().length < 10}
                className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs disabled:opacity-50 transition-colors flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Submitting...' : 'Send Report'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
