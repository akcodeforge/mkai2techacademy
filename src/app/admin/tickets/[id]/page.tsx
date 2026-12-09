'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Send,
  User,
  Clock,
  CheckCircle2,
  AlertCircle,
  Shield,
  Layers,
  ChevronDown,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function AdminTicketDetailPage() {
  const params = useParams();
  const router = useRouter();
  const ticketId = params.id as string;

  const [ticket, setTicket] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [replyMessage, setReplyMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    fetchTicket();
  }, [ticketId]);

  const fetchTicket = async () => {
    try {
      const res = await fetch(`/api/admin/tickets/${ticketId}`);
      if (res.ok) {
        const json = await res.json();
        setTicket(json.ticket);
      }
    } catch (err) {
      console.error('Failed to load ticket:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyMessage.trim()) return;
    setSending(true);

    try {
      const res = await fetch(`/api/admin/tickets/${ticketId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: replyMessage }),
      });

      if (res.ok) {
        setReplyMessage('');
        fetchTicket();
      }
    } catch (err) {
      console.error('Reply failed:', err);
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    setUpdatingStatus(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/tickets/${ticketId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });

      if (res.ok) {
        setStatusMsg(`Status successfully changed to ${newStatus}`);
        fetchTicket();
        setTimeout(() => setStatusMsg(null), 3000);
      }
    } catch (err) {
      console.error('Failed to change status:', err);
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Retrieving ticket thread & student metadata...</span>
        </div>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="p-8 text-center text-slate-400 space-y-4">
        <h2 className="text-lg font-bold text-white">Ticket Not Found or Access Forbidden</h2>
        <Link href="/admin/tickets" className="text-amber-400 hover:underline text-sm">
          &larr; Back to Tickets Desk
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/tickets"
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-amber-400">
                {ticket.ticketNumber}
              </span>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {ticket.category}
              </span>
            </div>
            <h1 className="text-xl font-bold text-white mt-1">{ticket.subject}</h1>
          </div>
        </div>

        {/* Status Dropdown Selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">Status:</span>
          <select
            value={ticket.status}
            disabled={updatingStatus}
            onChange={(e) => handleStatusChange(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-amber-400 focus:outline-none focus:border-amber-400"
          >
            <option value="OPEN">OPEN</option>
            <option value="IN_PROGRESS">IN_PROGRESS</option>
            <option value="RESOLVED">RESOLVED</option>
            <option value="CLOSED">CLOSED</option>
          </select>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Student Meta Pill */}
      <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-full bg-slate-800 flex items-center justify-center font-bold text-slate-300">
            {ticket.student?.name?.slice(0, 2).toUpperCase() || 'ST'}
          </div>
          <div>
            <span className="font-bold text-white block">{ticket.student?.name}</span>
            <span className="text-slate-400 text-[11px]">{ticket.student?.email}</span>
          </div>
        </div>

        {ticket.student?.studentProfile && (
          <div className="flex items-center gap-4 text-slate-400 text-[11px]">
            {ticket.student.studentProfile.mobile && (
              <span>Mobile: {ticket.student.studentProfile.mobile}</span>
            )}
            {ticket.student.studentProfile.city && (
              <span>Location: {ticket.student.studentProfile.city}, {ticket.student.studentProfile.state}</span>
            )}
          </div>
        )}
      </div>

      {/* Messages Thread */}
      <div className="space-y-4 pt-2">
        {ticket.messages.map((msg: any) => {
          const isAdmin = msg.sender?.role === 'SUPER_ADMIN' || msg.sender?.role === 'BATCH_ADMIN';
          return (
            <div
              key={msg.id}
              className={`flex gap-3 max-w-2xl ${
                isAdmin ? 'ml-auto flex-row-reverse' : 'mr-auto'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                  isAdmin
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'bg-slate-800 text-slate-300 border border-slate-700'
                }`}
              >
                {isAdmin ? 'AD' : 'ST'}
              </div>

              <div
                className={`p-4 rounded-2xl text-xs space-y-1.5 shadow-md ${
                  isAdmin
                    ? 'bg-amber-500/15 border border-amber-500/30 text-slate-100 rounded-tr-none'
                    : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-tl-none'
                }`}
              >
                <div className="flex items-center justify-between gap-4 text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-300">
                    {isAdmin ? `${msg.sender?.name || 'Administrator'} (Staff)` : msg.sender?.name || 'Student'}
                  </span>
                  <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <p className="leading-relaxed whitespace-pre-wrap">{msg.message}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Reply Input Box */}
      <form onSubmit={handleSendReply} className="pt-4 border-t border-slate-800">
        <div className="flex gap-3">
          <input
            type="text"
            value={replyMessage}
            onChange={(e) => setReplyMessage(e.target.value)}
            placeholder="Type your official administrative or academic response..."
            className="flex-1 px-4 py-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 text-xs focus:outline-none focus:border-amber-400"
          />
          <button
            type="submit"
            disabled={sending || !replyMessage.trim()}
            className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2 disabled:opacity-50 transition-colors shadow-md"
          >
            <Send className="w-4 h-4" />
            <span>{sending ? 'Sending...' : 'Send Reply'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
