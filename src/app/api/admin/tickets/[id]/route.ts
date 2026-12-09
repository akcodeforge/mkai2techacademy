import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth, checkBatchScope } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const ticketId = params.id;

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        student: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarUrl: true,
            studentProfile: {
              select: {
                mobile: true,
                city: true,
                state: true,
              },
            },
          },
        },
        messages: {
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
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!ticket) {
      return NextResponse.json({ error: 'Support ticket not found.' }, { status: 404 });
    }

    // Role-based scope check: If Batch Admin, ticket must belong to assigned batch
    if (auth.user.role === UserRole.BATCH_ADMIN) {
      if (!ticket.batchId) {
        return NextResponse.json(
          { error: 'Forbidden: Global and payment tickets are restricted to Super Administrators.' },
          { status: 403 }
        );
      }
      const hasScope = await checkBatchScope(auth.user.id, auth.user.role, ticket.batchId);
      if (!hasScope) {
        return NextResponse.json(
          { error: 'Forbidden: You do not have assignment permissions for this batch ticket.' },
          { status: 403 }
        );
      }
    }

    return NextResponse.json({ success: true, ticket });
  } catch (error: any) {
    console.error('Admin ticket detail error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve ticket', details: error.message },
      { status: 500 }
    );
  }
}
