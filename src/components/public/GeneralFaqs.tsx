'use client';

import React, { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';

export interface FAQItem {
  id: string;
  category: string;
  question: string;
  answer: string;
  order: number;
  batchId?: string | null;
}

interface GeneralFaqsProps {
  faqs: FAQItem[];
  title?: string;
  subtitle?: string;
  isUnavailable?: boolean;
  cms?: {
    subtitle?: string;
    heading?: string;
    description?: string;
    isVisible?: boolean;
  };
}

export default function GeneralFaqs({
  faqs,
  title = 'Frequently Asked Questions',
  subtitle = 'Clear answers to common questions about admissions, our recorded LMS, payment methods, and student policies.',
  isUnavailable = false,
  cms,
}: GeneralFaqsProps) {
  const [openId, setOpenId] = useState<string | null>(faqs.length > 0 ? faqs[0].id : null);

  if (cms?.isVisible === false) return null;

  const toggle = (id: string) => {
    setOpenId(openId === id ? null : id);
  };

  return (
    <section className="py-24 bg-cream-50/50 border-b border-navy-100/60">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-14 space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-navy-800 bg-navy-100/70 px-3.5 py-1 rounded-full">
            {cms?.subtitle || 'Help & Information'}
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-navy-900 tracking-tight">
            {cms?.heading || title}
          </h2>
          <p className="text-sm md:text-base text-gray-600 max-w-xl mx-auto">
            {cms?.description || subtitle}
          </p>
        </div>

        {/* Accordion FAQ List (PRD §5: no FAQ search) */}
        {faqs.length === 0 ? (
          <div className="p-8 rounded-2xl border border-navy-100 bg-white text-center space-y-2">
            <p className="text-sm font-bold text-navy-900">
              {isUnavailable
                ? 'FAQs Temporarily Unavailable'
                : 'No General FAQs Published Yet'}
            </p>
            <p className="text-xs text-gray-600">
              {isUnavailable
                ? 'Unable to load FAQ records right now. Please contact our desk directly below.'
                : 'General admissions and platform FAQs will appear here once published.'}
            </p>
          </div>
        ) : (
        <div className="space-y-4 text-left">
          {faqs.map((faq) => {
            const isOpen = openId === faq.id;
            return (
              <div
                key={faq.id}
                className="bg-white rounded-2xl border border-navy-100 overflow-hidden shadow-xs transition-colors"
              >
                <button
                  onClick={() => toggle(faq.id)}
                  className="w-full px-6 py-5 flex items-center justify-between gap-4 text-left font-bold text-navy-900 hover:text-burgundy-800 transition-colors focus:outline-none"
                  aria-expanded={isOpen}
                >
                  <span className="text-base sm:text-lg leading-snug">
                    {faq.question}
                  </span>
                  <ChevronDown
                    className={`w-5 h-5 text-gray-400 shrink-0 transform transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-burgundy-800' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="px-6 pb-6 pt-1 text-sm md:text-base text-gray-600 leading-relaxed border-t border-gray-50">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        )}
      </div>
    </section>
  );
}
