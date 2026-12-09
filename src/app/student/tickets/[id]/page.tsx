'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Send,
  User,
  ShieldAlert,
  Clock,
  CheckCircle2,
  FileText,
} from 'lucide-react';

export default function StudentTicketDetailPage() {
  const params = useParams();
  const ticketId = params.id as string;

  const [ticket, setTicket] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [replyMessage, setReplyMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    fetchTicket();
  }, [ticketId]);

  const fetchTicket = async () => {
    try {
      const res = await fetch(`/api/student/tickets/${ticketId}`);
      if (res.ok) {
        const json = await res.json();
        setTicket(json.ticket);
      }
    } catch (err) {
      console.error('Error fetching ticket thread:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyMessage.trim()) return;
    setSending(true);

    try {
      const res = await fetch(`/api/student/tickets/${ticketId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: replyMessage }),
      });

      if (res.ok) {
        setReplyMessage('');
        fetchTicket();
      }
    } catch (err) {
      console.error('Error sending reply:', err);
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Retrieving ticket thread...</span>
        </div>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="p-8 text-center text-slate-400 space-y-4">
        <h2 className="text-lg font-bold text-white">Ticket Not Found</h2>
        <Link href="/student/tickets" className="text-amber-400 hover:underline text-sm">
          &larr; Back to all tickets
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <Link
            href="/student/tickets"
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-amber-400">
                {ticket.ticketNumber}
              </span>
              <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                {ticket.category}
              </span>
            </div>
            <h1 className="text-xl font-bold text-white mt-1">{ticket.subject}</h1>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${
            ticket.status === 'RESOLVED'
              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
              : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
          }`}
        >
          {ticket.status === 'RESOLVED' ? (
            <CheckCircle2 className="w-3.5 h-3.5" />
          ) : (
            <Clock className="w-3.5 h-3.5" />
          )}
          <span>{ticket.status}</span>
        </span>
      </div>

      {/* Messages Thread */}
      <div className="space-y-4">
        {ticket.messages.map((msg: any) => {
          const isStudent = msg.sender?.role === 'STUDENT';
          return (
            <div
              key={msg.id}
              className={`flex gap-3 max-w-2xl ${
                isStudent ? 'ml-auto flex-row-reverse' : 'mr-auto'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                  isStudent
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-amber-400 border border-slate-700'
                }`}
              >
                {isStudent ? 'You' : 'FA'}
              </div>

              <div
                className={`p-4 rounded-2xl text-xs space-y-1.5 shadow-md ${
                  isStudent
                    ? 'bg-amber-500/15 border border-amber-500/30 text-slate-100 rounded-tr-none'
                    : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-tl-none'
                }`}
              >
                <div className="flex items-center justify-between gap-4 text-[10px] text-slate-400">
                  <span className="font-semibold text-slate-300">
                    {isStudent ? 'You' : msg.sender?.name || 'Faculty / Administration'}
                  </span>
                  <span>{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <p className="leading-relaxed whitespace-pre-wrap">{msg.message}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Reply Box */}
      {ticket.status !== 'CLOSED' && ticket.status !== 'RESOLVED' ? (
        <form onSubmit={handleSendReply} className="pt-4 border-t border-slate-800">
          <div className="flex gap-3">
            <input
              type="text"
              value={replyMessage}
              onChange={(e) => setReplyMessage(e.target.value)}
              placeholder="Type your response to faculty / admin..."
              className="flex-1 px-4 py-3 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 text-xs focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={sending || !replyMessage.trim()}
              className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2 disabled:opacity-50 transition-colors shadow-md"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? 'Sending...' : 'Reply'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-400">
          This support ticket is marked as {ticket.status.toLowerCase()}. Reopening resolved tickets is not permitted. Please create a new ticket if you need additional help.
        </div>
      )}
    </div>
  );
}
