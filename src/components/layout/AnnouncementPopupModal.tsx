'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { X, Bell, ArrowRight } from 'lucide-react';

interface PopupData {
  id: string;
  title: string;
  content: string;
  imageUrl?: string | null;
  ctaText?: string | null;
  ctaLink?: string | null;
  placement: string;
  targetAudience: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export default function AnnouncementPopupModal() {
  const [popup, setPopup] = useState<PopupData | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    // Fetch active popups
    fetch('/api/public/cms?type=popups')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.popups && data.popups.length > 0) {
          const activePopup = data.popups[0];
          // Check if dismissed in this session
          const dismissed = sessionStorage.getItem(`mkan2_popup_dismissed_${activePopup.id}`);
          if (!dismissed) {
            setPopup(activePopup);
            // Slight delay for smooth appearance
            setTimeout(() => setIsOpen(true), 1200);
          }
        }
      })
      .catch((err) => console.error('Failed to load announcement popup:', err));
  }, []);

  const handleDismiss = () => {
    if (popup) {
      sessionStorage.setItem(`mkan2_popup_dismissed_${popup.id}`, 'true');
    }
    setIsOpen(false);
  };

  if (!isOpen || !popup) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={popup.title}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy-900/60 backdrop-blur-sm animate-fadeIn"
    >
      <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-navy-100 overflow-hidden transform transition-all animate-scaleUp">
        {/* Header Bar */}
        <div className="bg-navy-900 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-gold-400">
            <Bell className="w-5 h-5 animate-bounce" />
            <span className="text-xs font-bold uppercase tracking-wider text-cream-50">
              Academy Announcement
            </span>
          </div>
          <button
            onClick={handleDismiss}
            className="text-gray-400 hover:text-white transition-colors p-1 rounded-lg hover:bg-navy-800 focus:outline-none"
            aria-label="Close Announcement"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 md:p-8 space-y-4 text-left">
          <h2 className="text-xl md:text-2xl font-black text-navy-900 tracking-tight leading-snug">
            {popup.title}
          </h2>
          <p className="text-sm md:text-base text-gray-600 leading-relaxed">
            {popup.content}
          </p>

          {/* Action CTAs */}
          <div className="pt-4 flex flex-col sm:flex-row items-center gap-3">
            {popup.ctaLink && popup.ctaText ? (
              <Link
                href={popup.ctaLink}
                onClick={handleDismiss}
                className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-burgundy-800 hover:bg-burgundy-900 text-white font-bold text-sm shadow-md transition-all"
              >
                <span>{popup.ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            ) : null}
            <button
              onClick={handleDismiss}
              className="w-full sm:w-auto px-5 py-3 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 font-semibold text-sm transition-colors"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
