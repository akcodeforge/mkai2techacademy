import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status');
    const category = searchParams.get('category');
    const query = searchParams.get('query');

    const where: any = {};
    if (status && status !== 'ALL') {
      where.status = status;
    }
    if (category && category !== 'ALL') {
      where.category = category;
    }
    if (query && query.trim()) {
      where.OR = [
        { ticketNumber: { contains: query.trim() } },
        { subject: { contains: query.trim() } },
        { student: { name: { contains: query.trim() } } },
        { student: { email: { contains: query.trim() } } },
      ];
    }

    const tickets = await prisma.ticket.findMany({
      where,
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const statusCounts = {
      all: await prisma.ticket.count(),
      open: await prisma.ticket.count({ where: { status: 'OPEN' } }),
      inProgress: await prisma.ticket.count({ where: { status: 'IN_PROGRESS' } }),
      resolved: await prisma.ticket.count({ where: { status: 'RESOLVED' } }),
      closed: await prisma.ticket.count({ where: { status: 'CLOSED' } }),
    };

    return NextResponse.json({
      success: true,
      statusCounts,
      tickets,
    });
  } catch (error: any) {
    console.error('Super Admin tickets fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve support tickets', details: error.message },
      { status: 500 }
    );
  }
}
