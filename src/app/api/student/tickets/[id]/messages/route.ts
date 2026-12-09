import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const ticketId = params.id;
    const body = await req.json();
    const { message } = body;

    if (!message || typeof message !== 'string' || message.trim().length < 2) {
      return NextResponse.json(
        { error: 'Message cannot be empty.' },
        { status: 400 }
      );
    }

    // Verify student owns this ticket and it's not closed
    const ticket = await prisma.ticket.findFirst({
      where: {
        id: ticketId,
        studentId: auth.user.id,
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: 'Ticket not found or forbidden.' }, { status: 404 });
    }

    if (ticket.status === 'CLOSED' || ticket.status === 'RESOLVED') {
      return NextResponse.json(
        { error: 'Ticket is marked as resolved or closed. Reopening resolved tickets is not permitted. Please submit a new support ticket.' },
        { status: 400 }
      );
    }

    // Create message and touch ticket updatedAt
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

    await prisma.ticket.update({
      where: { id: ticketId },
      data: { updatedAt: new Date() },
    });

    return NextResponse.json({
      success: true,
      message: newMessage,
    });
  } catch (error: any) {
    console.error('Ticket reply error:', error);
    return NextResponse.json({ error: 'Failed to post message', details: error.message }, { status: 500 });
  }
}
