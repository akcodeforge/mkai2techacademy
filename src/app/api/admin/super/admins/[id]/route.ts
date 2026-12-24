import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

/**
 * PUT: Edit permitted BATCH_ADMIN details (name, isActive).
 */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const targetId = typeof params?.id === 'string' ? params.id.trim() : '';
  if (!targetId) {
    return NextResponse.json({ success: false, error: 'Administrator ID is required.' }, { status: 400 });
  }
  if (targetId === auth.user.id) {
    return NextResponse.json({ success: false, error: 'Self-modification is forbidden on this endpoint.' }, { status: 403 });
  }

  try {
    const target = await prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, name: true, email: true, role: true, isActive: true, deletedAt: true },
    });
    if (!target || target.deletedAt !== null) {
      return NextResponse.json({ success: false, error: 'Administrator not found.' }, { status: 404 });
    }
    if (target.role !== UserRole.BATCH_ADMIN) {
      return NextResponse.json({ success: false, error: 'Only BATCH_ADMIN accounts can be edited here.' }, { status: 403 });
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const data: { name?: string; isActive?: boolean } = {};
    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) return NextResponse.json({ success: false, error: 'name cannot be empty.' }, { status: 400 });
      data.name = name;
    }
    if (body.isActive !== undefined) {
      if (typeof body.isActive !== 'boolean') {
        return NextResponse.json({ success: false, error: 'isActive must be a boolean.' }, { status: 400 });
      }
      data.isActive = body.isActive;
    }

    const clientIp = resolveClientIp(req);
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: targetId },
        data,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          twoFactorEnabled: true,
          mustChangePassword: true,
        },
      });
      await logAuditEvent({
        adminId: auth.user.id,
        action: 'UPDATE_BATCH_ADMIN',
        entityType: 'User',
        entityId: u.id,
        oldValues: { name: target.name, isActive: target.isActive },
        newValues: { name: u.name, isActive: u.isActive },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent') ?? null,
        tx,
      });
      return u;
    });

    return NextResponse.json({ success: true, admin: updated });
  } catch (error) {
    console.error('Update batch admin error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update Batch Administrator.' }, { status: 500 });
  }
}

/**
 * DELETE: Safely deactivate/soft-delete an admin account (SUPER_ADMIN or BATCH_ADMIN),
 * revoke all course & batch assignments, invalidate active sessions via tokenVersion increment,
 * and preserve all AuditEvent / historical records.
 */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const targetId = typeof params?.id === 'string' ? params.id.trim() : '';
  if (!targetId) {
    return NextResponse.json({ success: false, error: 'Administrator ID is required.' }, { status: 400 });
  }
  if (targetId === auth.user.id) {
    return NextResponse.json(
      { success: false, error: 'You cannot delete your own currently logged-in Super Admin account.' },
      { status: 403 }
    );
  }

  try {
    const target = await prisma.user.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        deletedAt: true,
        adminProfile: { select: { id: true } },
      },
    });

    if (!target || target.deletedAt !== null) {
      return NextResponse.json({ success: false, error: 'Administrator not found.' }, { status: 404 });
    }
    if (target.role !== UserRole.SUPER_ADMIN && target.role !== UserRole.BATCH_ADMIN) {
      return NextResponse.json(
        { success: false, error: 'Target account is not an administrator.' },
        { status: 400 }
      );
    }

    if (target.role === UserRole.SUPER_ADMIN) {
      const activeSuperCount = await prisma.user.count({
        where: { role: UserRole.SUPER_ADMIN, isActive: true, deletedAt: null },
      });
      if (activeSuperCount <= 1) {
        return NextResponse.json(
          { success: false, error: 'Cannot delete the last active SUPER_ADMIN account.' },
          { status: 409 }
        );
      }
    }

    const clientIp = resolveClientIp(req);
    await prisma.$transaction(async (tx) => {
      if (target.adminProfile?.id) {
        await tx.adminBatchAssignment.deleteMany({
          where: { adminProfileId: target.adminProfile.id },
        });
        await tx.courseTeacherAssignment.deleteMany({
          where: { adminProfileId: target.adminProfile.id },
        });
      }

      await tx.user.update({
        where: { id: targetId },
        data: {
          isActive: false,
          deletedAt: new Date(),
          tokenVersion: { increment: 1 },
        },
      });

      await logAuditEvent({
        adminId: auth.user.id,
        action: 'DELETE_ADMIN_ACCOUNT',
        entityType: 'User',
        entityId: target.id,
        oldValues: {
          id: target.id,
          name: target.name,
          email: target.email,
          role: target.role,
          isActive: target.isActive,
        },
        newValues: {
          isActive: false,
          deletedAt: 'SET',
          assignmentsRevoked: true,
          sessionsInvalidated: true,
        },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent') ?? null,
        tx,
      });
    });

    return NextResponse.json({
      success: true,
      message: `${target.role === UserRole.SUPER_ADMIN ? 'Super Admin' : 'Batch Admin'} "${target.name}" has been deactivated, sessions invalidated, and assignments revoked.`,
    });
  } catch (error) {
    console.error('Delete admin account error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete administrator account.' }, { status: 500 });
  }
}
