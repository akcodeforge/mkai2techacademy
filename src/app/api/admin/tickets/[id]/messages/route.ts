import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, checkBatchScope } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const ticketId = params.id;
    const body = await req.json();
    const { message } = body;

    if (!message || typeof message !== 'string' || message.trim().length < 2) {
      return NextResponse.json({ error: 'Message cannot be empty.' }, { status: 400 });
    }

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: { student: true },
    });

    if (!ticket) {
      return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 });
    }

    // Role-based scope verification
    if (auth.user.role === UserRole.BATCH_ADMIN) {
      if (!ticket.batchId) {
        return NextResponse.json(
          { error: 'Forbidden: Global tickets can only be managed by Super Admins.' },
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

    // Create the message
    const newMessage = await prisma.ticketMessage.create({
      data: {
        ticketId,
        senderId: auth.user.id,
        message: message.trim(),
      },
      include: {
        sender: {
          select: {
            id: true,
            name: true,
            role: true,
            avatarUrl: true,
          },
        },
      },
    });

    // If ticket was OPEN, transition to IN_PROGRESS
    const nextStatus = ticket.status === 'OPEN' ? 'IN_PROGRESS' : ticket.status;
    await prisma.ticket.update({
      where: { id: ticketId },
      data: {
        status: nextStatus,
        updatedAt: new Date(),
      },
    });

    // Create notification for student
    await prisma.notification.create({
      data: {
        userId: ticket.studentId,
        title: `Reply on Ticket ${ticket.ticketNumber}`,
        message: `${auth.user.name || 'Academy Administration'} replied to: "${ticket.subject}"`,
        link: `/student/tickets/${ticket.id}`,
      },
    });

    return NextResponse.json({
      success: true,
      message: newMessage,
    });
  } catch (error: any) {
    console.error('Admin ticket reply error:', error);
    return NextResponse.json(
      { error: 'Failed to post reply', details: error.message },
      { status: 500 }
    );
  }
}
