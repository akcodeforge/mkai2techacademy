import { NextRequest, NextResponse } from 'next/server';
import { Prisma, ValidityType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

const VALID_VALIDITY_TYPES = new Set<string>(Object.values(ValidityType));

/**
 * GET: List all non-deleted batches for Super Admin management.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const [batches, categories] = await Promise.all([
      prisma.batch.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        include: {
          category: { select: { id: true, name: true, slug: true } },
          _count: { select: { subjects: true, orders: true, entitlements: true, adminAssignments: true } },
        },
      }),
      prisma.category.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true },
      }),
    ]);
    return NextResponse.json({ success: true, batches, categories, count: batches.length });
  } catch (error) {
    console.error('Super Admin batches list error:', error);
    return NextResponse.json({ success: false, error: 'Failed to retrieve batches.' }, { status: 500 });
  }
}

/**
 * POST: Create a new batch for Super Admin management.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';

    if (!name || !slug || !description || !categoryId) {
      return NextResponse.json(
        { success: false, error: 'name, slug, description, and categoryId are required.' },
        { status: 400 }
      );
    }

    const basePriceNum = Number(body.basePrice);
    if (!Number.isFinite(basePriceNum) || basePriceNum < 0) {
      return NextResponse.json({ success: false, error: 'basePrice must be a valid non-negative number.' }, { status: 400 });
    }

    let discountedPriceNum: number | null = null;
    if (body.discountedPrice !== undefined && body.discountedPrice !== null && body.discountedPrice !== '') {
      discountedPriceNum = Number(body.discountedPrice);
      if (!Number.isFinite(discountedPriceNum) || discountedPriceNum < 0 || discountedPriceNum > basePriceNum) {
        return NextResponse.json({ success: false, error: 'discountedPrice must be between 0 and basePrice.' }, { status: 400 });
      }
    }

    const validityTypeRaw =
      typeof body.validityType === 'string' && body.validityType.trim() ? body.validityType.trim() : ValidityType.YEAR_1;
    if (!VALID_VALIDITY_TYPES.has(validityTypeRaw)) {
      return NextResponse.json({ success: false, error: 'Invalid validityType.' }, { status: 400 });
    }
    const validityType = validityTypeRaw as ValidityType;

    let customDays: number | null = null;
    if (validityType === ValidityType.CUSTOM_DAYS) {
      const parsedDays = Number(body.customDays);
      if (!Number.isInteger(parsedDays) || parsedDays <= 0) {
        return NextResponse.json({ success: false, error: 'customDays must be a positive integer.' }, { status: 400 });
      }
      customDays = parsedDays;
    }

    const [category, existingSlug] = await Promise.all([
      prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } }),
      prisma.batch.findUnique({ where: { slug }, select: { id: true } }),
    ]);

    if (!category) {
      return NextResponse.json({ success: false, error: 'Referenced categoryId does not exist.' }, { status: 400 });
    }
    if (existingSlug) {
      return NextResponse.json({ success: false, error: 'A batch with this slug already exists.' }, { status: 409 });
    }

    const created = await prisma.batch.create({
      data: {
        name,
        slug,
        description,
        categoryId,
        targetExam: typeof body.targetExam === 'string' && body.targetExam.trim() ? body.targetExam.trim() : null,
        isPublished: typeof body.isPublished === 'boolean' ? body.isPublished : false,
        basePrice: new Prisma.Decimal(basePriceNum.toFixed(2)),
        discountedPrice: discountedPriceNum !== null ? new Prisma.Decimal(discountedPriceNum.toFixed(2)) : null,
        validityType,
        customDays,
        startDate: body.startDate ? new Date(String(body.startDate)) : null,
        endDate: body.endDate ? new Date(String(body.endDate)) : null,
      },
      include: { category: { select: { id: true, name: true, slug: true } } },
    });

    const clientIp = resolveClientIp(req);
    await logAuditEvent({
      adminId: auth.user.id,
      action: 'CREATE_BATCH',
      entityType: 'Batch',
      entityId: created.id,
      newValues: { id: created.id, name: created.name, slug: created.slug, isPublished: created.isPublished },
      ipAddress: clientIp.auditIp,
      userAgent: req.headers?.get?.('user-agent') ?? null,
    });

    return NextResponse.json({ success: true, batch: created }, { status: 201 });
  } catch (error) {
    console.error('Super Admin create batch error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create batch.' }, { status: 500 });
  }
}
