'use client';

import React, { useState, useEffect } from 'react';

interface SessionWatermarkProps {
  userIdentifier?: string;
  studentEmail?: string;
  studentId?: string;
}

/**
 * Mask student email for privacy (e.g., amit.verma@example.com -> am***a@example.com)
 */
export function maskStudentEmail(email: string): string {
  if (!email || !email.includes('@')) return email || '';
  const [username, domain] = email.split('@');
  if (username.length <= 2) {
    return `${username[0]}*@${domain}`;
  }
  const prefix = username.slice(0, 2);
  const suffix = username.slice(-1);
  return `${prefix}***${suffix}@${domain}`;
}

/**
 * Visible Session Watermark Component
 *
 * Privacy-Preserving Watermark Specifications:
 * 1. Displays masked student email or student ID (e.g. am***a@example.com or AMIT9921).
 * 2. Displays current session timestamp.
 * 3. NO visible IP address is displayed, ensuring student network privacy.
 * 4. Drifts dynamically across the video container every 12 seconds with low opacity (0.15 - 0.25).
 *
 * DISCLAIMER & PRD COMPLIANCE:
 * This component acts strictly as a visual session deterrent to discourage unauthorized
 * distribution. It is NOT advertised or claimed as complete screenshot, screencast, or
 * hardware-level recording prevention.
 */
export default function SessionWatermark({
  userIdentifier,
  studentEmail,
  studentId,
}: SessionWatermarkProps) {
  const [position, setPosition] = useState({ top: '22%', left: '28%' });
  const [timestamp, setTimestamp] = useState<string>('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTimestamp(
        now.toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
    };

    updateTime();

    const timer = setInterval(() => {
      const randomTop = Math.floor(15 + Math.random() * 65);
      const randomLeft = Math.floor(10 + Math.random() * 65);
      setPosition({ top: `${randomTop}%`, left: `${randomLeft}%` });
      updateTime();
    }, 12000);

    return () => clearInterval(timer);
  }, []);

  // Compute privacy-protected label (Masked Email or Student ID, with NO IP)
  let displayIdentifier = 'STUDENT-SESSION';
  if (studentEmail) {
    displayIdentifier = maskStudentEmail(studentEmail);
    if (studentId) displayIdentifier += ` • ${studentId}`;
  } else if (studentId) {
    displayIdentifier = `STU-${studentId}`;
  } else if (userIdentifier) {
    if (userIdentifier.includes('@')) {
      displayIdentifier = maskStudentEmail(userIdentifier);
    } else {
      displayIdentifier = userIdentifier;
    }
  }

  return (
    <div
      className="absolute pointer-events-none z-20 select-none transition-all duration-1000 ease-in-out opacity-20"
      style={{ top: position.top, left: position.left }}
      aria-hidden="true"
    >
      <div className="bg-black/40 backdrop-blur-[1px] px-2.5 py-1 rounded text-[11px] font-mono text-white/80 border border-white/10 tracking-wider flex items-center gap-2 shadow-sm">
        <span className="font-semibold">{displayIdentifier}</span>
        {timestamp && <span className="text-[10px] text-white/60">• {timestamp}</span>}
      </div>
    </div>
  );
}
