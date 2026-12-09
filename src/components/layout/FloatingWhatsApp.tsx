'use client';

import React from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { ACADEMY_CONFIG } from '@/lib/config/academyConfig';

interface FloatingWhatsAppProps {
  phoneNumber?: string;
  defaultMessage?: string;
}

export default function FloatingWhatsApp({
  phoneNumber = ACADEMY_CONFIG.phoneWhatsApp.rawNumber,
  defaultMessage = 'Hello M KAI² TECH ACADEMY, I would like to enquire about courses and admissions.',
}: FloatingWhatsAppProps) {
  const isConfigured = Boolean(phoneNumber && phoneNumber.length > 5);

  const whatsappUrl = isConfigured
    ? `https://wa.me/${phoneNumber.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(defaultMessage)}`
    : '/contact-us';

  return (
    <aside aria-label="WhatsApp Support Contact">
      <Link
        href={whatsappUrl}
        target={isConfigured ? '_blank' : '_self'}
        rel={isConfigured ? 'noopener noreferrer' : undefined}
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 bg-[#25D366] text-white px-4 py-3 rounded-full shadow-2xl hover:bg-[#20ba59] transition-all hover:scale-105 group focus:outline-none focus:ring-4 focus:ring-green-300"
        aria-label="Contact M KAI² TECH ACADEMY Desk"
      >
        <MessageCircle className="w-6 h-6 fill-current" />
        <span className="text-sm font-bold tracking-tight hidden sm:inline-block pr-1">
          {isConfigured ? 'Chat with Us' : 'Contact Desk'}
        </span>
      </Link>
    </aside>
  );
}
