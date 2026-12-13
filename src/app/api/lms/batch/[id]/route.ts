import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkBatchScope, getAuthorizedSubjectIds, requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { EntitlementService } from '@/lib/services/entitlementService';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const batchId = params.id;

    if (auth.user.role === UserRole.BATCH_ADMIN) {
      const hasBatchAccess = await checkBatchScope(auth.user.id, auth.user.role, batchId);
      if (!hasBatchAccess) {
        return NextResponse.json(
          { error: 'Forbidden: You are not assigned to this batch.' },
          { status: 403 }
        );
      }
    } else if (auth.user.role === UserRole.STUDENT) {
      const entitlement = await EntitlementService.checkEntitlement(auth.user.id, 'BATCH', batchId);
      if (!entitlement.hasAccess) {
        return NextResponse.json(
          {
            error: 'Access Denied: You do not have an active enrollment for this batch.',
            reason: entitlement.reason,
            isEnrolled: false,
            isExpired: entitlement.isExpired,
          },
          { status: 403 }
        );
      }
    }

    const batch = await prisma.batch.findUnique({
      where: { id: batchId },
      include: {
        category: { select: { name: true } },
        announcements: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        subjects: {
          orderBy: { order: 'asc' },
          include: {
            chapters: {
              orderBy: { order: 'asc' },
              include: {
                topics: {
                  orderBy: { order: 'asc' },
                  include: {
                    lectures: {
                      where: { isPublished: true, deletedAt: null },
                      orderBy: { order: 'asc' },
                      include: {
                        materials: true,
                        progressRecords: {
                          where: { userId: auth.user.id },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!batch) {
      return NextResponse.json({ error: 'Batch not found.' }, { status: 404 });
    }

    const allowedSubjectIds = await getAuthorizedSubjectIds(auth.user.id, auth.user.role, {
      batchId,
    });
    const scopedBatch =
      allowedSubjectIds === null
        ? batch
        : {
            ...batch,
            subjects: batch.subjects.filter((s) => allowedSubjectIds.has(s.id)),
          };

    const progress = await EntitlementService.getProductProgress(auth.user.id, 'BATCH', batchId);

    return NextResponse.json({
      success: true,
      isEnrolled: true,
      progress,
      batch: scopedBatch,
    });
  } catch (error: any) {
    console.error('LMS batch hierarchy error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve batch hierarchy', details: error.message },
      { status: 500 }
    );
  }
}
