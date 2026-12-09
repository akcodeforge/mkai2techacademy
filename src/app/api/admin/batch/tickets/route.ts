import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.BATCH_ADMIN, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status');
    const category = searchParams.get('category');
    const query = searchParams.get('query');

    // 1. Identify assigned batches for this admin
    const assignments = await prisma.adminBatchAssignment.findMany({
      where: {
        adminProfile: {
          userId: auth.user.id,
        },
      },
      select: {
        batchId: true,
        batch: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    const assignedBatchIds = assignments.map((a) => a.batchId);

    // If Batch Admin has no assigned batches, return empty list immediately
    if (auth.user.role === UserRole.BATCH_ADMIN && assignedBatchIds.length === 0) {
      return NextResponse.json({
        success: true,
        assignedBatches: [],
        statusCounts: { all: 0, open: 0, inProgress: 0, resolved: 0, closed: 0 },
        tickets: [],
      });
    }

    const where: any = {};
    if (auth.user.role === UserRole.BATCH_ADMIN) {
      where.batchId = { in: assignedBatchIds };
    }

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
      all: await prisma.ticket.count({ where: auth.user.role === UserRole.BATCH_ADMIN ? { batchId: { in: assignedBatchIds } } : {} }),
      open: await prisma.ticket.count({ where: { status: 'OPEN', ...(auth.user.role === UserRole.BATCH_ADMIN ? { batchId: { in: assignedBatchIds } } : {}) } }),
      inProgress: await prisma.ticket.count({ where: { status: 'IN_PROGRESS', ...(auth.user.role === UserRole.BATCH_ADMIN ? { batchId: { in: assignedBatchIds } } : {}) } }),
      resolved: await prisma.ticket.count({ where: { status: 'RESOLVED', ...(auth.user.role === UserRole.BATCH_ADMIN ? { batchId: { in: assignedBatchIds } } : {}) } }),
      closed: await prisma.ticket.count({ where: { status: 'CLOSED', ...(auth.user.role === UserRole.BATCH_ADMIN ? { batchId: { in: assignedBatchIds } } : {}) } }),
    };

    return NextResponse.json({
      success: true,
      assignedBatches: assignments.map((a) => a.batch),
      statusCounts,
      tickets,
    });
  } catch (error: any) {
    console.error('Batch Admin tickets fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve batch support tickets', details: error.message },
      { status: 500 }
    );
  }
}
