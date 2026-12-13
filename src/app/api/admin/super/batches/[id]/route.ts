import { NextRequest, NextResponse } from 'next/server';
import { OrderStatus, Prisma, ValidityType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';
import { softDeleteEntity } from '@/lib/services/recycleBinService';

export const dynamic = 'force-dynamic';

const VALID_VALIDITY_TYPES = new Set<string>(Object.values(ValidityType));

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const batch = await prisma.batch.findFirst({
    where: { id: params.id, deletedAt: null },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      _count: { select: { subjects: true, orders: true, entitlements: true, adminAssignments: true } },
    },
  });
  if (!batch) return NextResponse.json({ success: false, error: 'Batch not found.' }, { status: 404 });
  return NextResponse.json({ success: true, batch });
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const batchId = typeof params?.id === 'string' ? params.id.trim() : '';
  if (!batchId) return NextResponse.json({ success: false, error: 'Batch ID is required.' }, { status: 400 });

  try {
    const existing = await prisma.batch.findFirst({ where: { id: batchId, deletedAt: null } });
    if (!existing) return NextResponse.json({ success: false, error: 'Batch not found.' }, { status: 404 });

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const data: Prisma.BatchUpdateInput = {};
    if (body.name !== undefined) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) return NextResponse.json({ success: false, error: 'name cannot be empty.' }, { status: 400 });
      data.name = name;
    }
    if (body.slug !== undefined) {
      const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
      if (!slug) return NextResponse.json({ success: false, error: 'slug cannot be empty.' }, { status: 400 });
      const dup = await prisma.batch.findFirst({ where: { slug, id: { not: batchId } }, select: { id: true } });
      if (dup) return NextResponse.json({ success: false, error: 'A batch with this slug already exists.' }, { status: 409 });
      data.slug = slug;
    }
    if (body.description !== undefined) {
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      if (!description) return NextResponse.json({ success: false, error: 'description cannot be empty.' }, { status: 400 });
      data.description = description;
    }
    if (body.categoryId !== undefined) {
      const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
      const cat = await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } });
      if (!cat) return NextResponse.json({ success: false, error: 'Referenced categoryId does not exist.' }, { status: 400 });
      data.category = { connect: { id: categoryId } };
    }
    if (body.isPublished !== undefined) {
      if (typeof body.isPublished !== 'boolean') {
        return NextResponse.json({ success: false, error: 'isPublished must be a boolean.' }, { status: 400 });
      }
      data.isPublished = body.isPublished;
    }
    if (body.validityType !== undefined) {
      const vt = typeof body.validityType === 'string' ? body.validityType.trim() : '';
      if (!VALID_VALIDITY_TYPES.has(vt)) return NextResponse.json({ success: false, error: 'Invalid validityType.' }, { status: 400 });
      data.validityType = vt as ValidityType;
    }

    const updated = await prisma.batch.update({
      where: { id: batchId },
      data,
      include: { category: { select: { id: true, name: true, slug: true } } },
    });

    const clientIp = resolveClientIp(req);
    await logAuditEvent({
      adminId: auth.user.id,
      action: 'UPDATE_BATCH',
      entityType: 'Batch',
      entityId: updated.id,
      oldValues: { name: existing.name, slug: existing.slug, isPublished: existing.isPublished },
      newValues: { name: updated.name, slug: updated.slug, isPublished: updated.isPublished },
      ipAddress: clientIp.auditIp,
      userAgent: req.headers?.get?.('user-agent') ?? null,
    });

    return NextResponse.json({ success: true, batch: updated });
  } catch (error) {
    console.error('Super Admin update batch error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update batch.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const batchId = typeof params?.id === 'string' ? params.id.trim() : '';
  if (!batchId) return NextResponse.json({ success: false, error: 'Batch ID is required.' }, { status: 400 });

  try {
    const clientIp = resolveClientIp(req);
    const userAgent = req.headers?.get?.('user-agent') ?? null;

    const outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Batch" WHERE id = ${batchId} AND "deletedAt" IS NULL FOR UPDATE
      `;
      if (locked.length === 0) return { kind: 'not_found' as const };

      const [activeEntitlements, activeOrders] = await Promise.all([
        tx.entitlement.count({ where: { batchId, isActive: true } }),
        tx.order.count({ where: { batchId, status: { in: [OrderStatus.SUCCESSFUL, OrderStatus.VERIFICATION_PENDING] } } }),
      ]);
      if (activeEntitlements > 0 || activeOrders > 0) return { kind: 'conflict' as const };

      const result = await softDeleteEntity({
        entityType: 'Batch',
        entityId: batchId,
        adminId: auth.user.id,
        ipAddress: clientIp.auditIp,
        userAgent,
        tx,
      });
      return { kind: 'deleted' as const, recycleBinId: result.id };
    });

    if (outcome.kind === 'not_found') return NextResponse.json({ success: false, error: 'Batch not found.' }, { status: 404 });
    if (outcome.kind === 'conflict') {
      return NextResponse.json(
        { success: false, error: 'Cannot delete batch with active entitlements or successful/pending-verification orders.' },
        { status: 409 }
      );
    }
    return NextResponse.json({ success: true, message: 'Batch moved to Recycle Bin (30-day retention).', recycleBinId: outcome.recycleBinId });
  } catch (error) {
    console.error('Super Admin soft-delete batch error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete batch.' }, { status: 500 });
  }
}
