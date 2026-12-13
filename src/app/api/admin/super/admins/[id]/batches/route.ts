import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

/**
 * PUT: Replace AdminBatchAssignment set for a BATCH_ADMIN user.
 */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const targetUserId = typeof params?.id === 'string' ? params.id.trim() : '';
  if (!targetUserId) {
    return NextResponse.json({ success: false, error: 'Administrator ID is required.' }, { status: 400 });
  }

  try {
    const body = (await req.json().catch(() => null)) as { batchIds?: unknown } | null;
    if (!body || !Array.isArray(body.batchIds)) {
      return NextResponse.json({ success: false, error: 'batchIds array is required.' }, { status: 400 });
    }
    const batchIds = Array.from(
      new Set(body.batchIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).map((id) => id.trim()))
    );

    const target = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true, deletedAt: true, adminProfile: { select: { id: true } } },
    });
    if (!target || target.deletedAt !== null) {
      return NextResponse.json({ success: false, error: 'Administrator not found.' }, { status: 404 });
    }
    if (target.role !== UserRole.BATCH_ADMIN || !target.adminProfile) {
      return NextResponse.json({ success: false, error: 'Batch assignments apply only to BATCH_ADMIN accounts.' }, { status: 400 });
    }

    const adminProfileId = target.adminProfile.id;
    const clientIp = resolveClientIp(req);

    await prisma.$transaction(async (tx) => {
      const oldAssignments = await tx.adminBatchAssignment.findMany({
        where: { adminProfileId },
        select: { batchId: true },
      });
      await tx.adminBatchAssignment.deleteMany({ where: { adminProfileId } });
      if (batchIds.length > 0) {
        await tx.adminBatchAssignment.createMany({
          data: batchIds.map((batchId) => ({ adminProfileId, batchId })),
        });
      }
      await logAuditEvent({
        adminId: auth.user.id,
        action: 'UPDATE_BATCH_ADMIN_ASSIGNMENTS',
        entityType: 'User',
        entityId: targetUserId,
        oldValues: { batchIds: oldAssignments.map((a) => a.batchId) },
        newValues: { batchIds },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent') ?? null,
        tx,
      });
    });

    return NextResponse.json({ success: true, batchIds });
  } catch (error) {
    console.error('Update batch admin assignments error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update batch assignments.' }, { status: 500 });
  }
}
