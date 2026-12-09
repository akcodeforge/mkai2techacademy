import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const tickets = await prisma.ticket.findMany({
      where: { studentId: auth.user.id },
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return NextResponse.json({ success: true, tickets });
  } catch (error: any) {
    console.error('Tickets fetch error:', error);
    return NextResponse.json({ error: 'Failed to retrieve support tickets', details: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { category, subject, message, batchId, lectureId } = body;

    const validCategories = ['PAYMENT', 'COURSE', 'VIDEO', 'ACCOUNT', 'OTHER'];
    if (!category || !validCategories.includes(category)) {
      return NextResponse.json(
        { error: `Invalid category. Must be one of: ${validCategories.join(', ')}` },
        { status: 400 }
      );
    }

    if (!subject || typeof subject !== 'string' || subject.trim().length < 5) {
      return NextResponse.json(
        { error: 'Subject must be at least 5 characters long.' },
        { status: 400 }
      );
    }

    if (!message || typeof message !== 'string' || message.trim().length < 10) {
      return NextResponse.json(
        { error: 'Message description must be at least 10 characters long.' },
        { status: 400 }
      );
    }

    // Generate unique Ticket Number (e.g. TIK-8472)
    const ticketNumber = `TIK-${Math.floor(1000 + Math.random() * 9000)}`;

    const ticket = await prisma.ticket.create({
      data: {
        ticketNumber,
        studentId: auth.user.id,
        category,
        subject: subject.trim(),
        status: 'OPEN',
        batchId: batchId || null,
        lectureId: lectureId || null,
        messages: {
          create: {
            senderId: auth.user.id,
            message: message.trim(),
          },
        },
      },
      include: {
        messages: true,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Support ticket submitted successfully.',
      ticket,
    });
  } catch (error: any) {
    console.error('Ticket creation error:', error);
    return NextResponse.json({ error: 'Failed to create support ticket', details: error.message }, { status: 500 });
  }
}
