import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.BATCH_ADMIN, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const assignments = await prisma.adminBatchAssignment.findMany({
      where: {
        adminProfile: {
          userId: auth.user.id,
        },
        batch: {
          deletedAt: null,
        },
      },
      include: {
        batch: {
          select: {
            id: true,
            name: true,
            slug: true,
            isPublished: true,
            validityType: true,
            category: { select: { name: true } },
            _count: {
              select: {
                subjects: true,
                entitlements: { where: { isActive: true } },
              },
            },
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });

    const batches = assignments.map((a) => ({
      ...a.batch,
      assignedAt: a.assignedAt,
    }));

    return NextResponse.json({ success: true, batches });
  } catch (error) {
    console.error('Fetch assigned batches error:', error);
    return NextResponse.json({ error: 'Failed to load assigned batches.' }, { status: 500 });
  }
}
