import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.BATCH_ADMIN, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const [batchAssignments, courseAssignments] = await Promise.all([
      prisma.adminBatchAssignment.findMany({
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
      }),
      prisma.courseTeacherAssignment.findMany({
        where: {
          adminProfile: {
            userId: auth.user.id,
          },
          course: {
            deletedAt: null,
          },
        },
        include: {
          course: {
            select: {
              id: true,
              title: true,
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
      }),
    ]);

    const batches = batchAssignments.map((a) => ({
      ...a.batch,
      assignedAt: a.assignedAt,
    }));

    const courses = courseAssignments.map((a) => ({
      ...a.course,
      assignedAt: a.assignedAt,
    }));

    return NextResponse.json({ success: true, batches, courses });
  } catch (error) {
    console.error('Fetch assigned courses and batches error:', error);
    return NextResponse.json(
      { error: 'Failed to load assigned courses and batches.' },
      { status: 500 }
    );
  }
}
