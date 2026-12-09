import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, checkBatchScope } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const ticketId = params.id;
    const body = await req.json();
    const { status } = body;

    const validStatuses = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
    if (!status || !validStatuses.includes(status)) {
      return NextResponse.json(
        { error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` },
        { status: 400 }
      );
    }

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
    });

    if (!ticket) {
      return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
    }

    // Role-based scope verification
    if (auth.user.role === UserRole.BATCH_ADMIN) {
      if (!ticket.batchId) {
        return NextResponse.json(
          { error: 'Forbidden: Global tickets can only be updated by Super Admins.' },
          { status: 403 }
        );
      }
      const hasScope = await checkBatchScope(auth.user.id, auth.user.role, ticket.batchId);
      if (!hasScope) {
        return NextResponse.json(
          { error: 'Forbidden: You are not assigned to this batch.' },
          { status: 403 }
        );
      }
    }

    const oldStatus = ticket.status;
    const updatedTicket = await prisma.ticket.update({
      where: { id: ticketId },
      data: {
        status,
        updatedAt: new Date(),
      },
    });

    // Record immutable AuditEvent
    await logAuditEvent({
      adminId: auth.user.id,
      action: 'TICKET_STATUS_UPDATED',
      entityType: 'Ticket',
      entityId: ticket.id,
      oldValues: { status: oldStatus },
      newValues: { status },
      ipAddress: resolveClientIp(req).auditIp,
      userAgent: req.headers.get('user-agent') || 'AdminPortal',
    });

    // Notify student if status changed to RESOLVED or CLOSED
    if (status === 'RESOLVED' || status === 'CLOSED') {
      await prisma.notification.create({
        data: {
          userId: ticket.studentId,
          title: `Ticket ${ticket.ticketNumber} ${status === 'RESOLVED' ? 'Resolved' : 'Closed'}`,
          message: `Your ticket regarding "${ticket.subject}" has been marked as ${status}.`,
          link: `/student/tickets/${ticket.id}`,
        },
      });
    }

    return NextResponse.json({
      success: true,
      ticket: updatedTicket,
    });
  } catch (error: any) {
    console.error('Ticket status update error:', error);
    return NextResponse.json(
      { error: 'Failed to update ticket status', details: error.message },
      { status: 500 }
    );
  }
}
