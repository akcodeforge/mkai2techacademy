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

function isSafeUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return false;
  if (val.startsWith('//')) return false;
  if (val.startsWith('/')) return true;
  try {
    const u = new URL(val);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * PUT: Update an existing non-deleted course for Super Admin management.
 */
export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const courseId = typeof params?.id === 'string' ? params.id.trim() : '';
  if (!courseId) {
    return NextResponse.json({ success: false, error: 'Course ID is required.' }, { status: 400 });
  }

  try {
    const existing = await prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Course not found.' }, { status: 404 });
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const data: Prisma.CourseUpdateInput = {};

    if (body.title !== undefined) {
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) {
        return NextResponse.json({ success: false, error: 'title cannot be empty.' }, { status: 400 });
      }
      data.title = title;
    }

    if (body.slug !== undefined) {
      const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
      if (!slug) {
        return NextResponse.json({ success: false, error: 'slug cannot be empty.' }, { status: 400 });
      }
      const dup = await prisma.course.findFirst({
        where: { slug, id: { not: courseId } },
        select: { id: true },
      });
      if (dup) {
        return NextResponse.json({ success: false, error: 'A course with this slug already exists.' }, { status: 409 });
      }
      data.slug = slug;
    }

    if (body.description !== undefined) {
      const description = typeof body.description === 'string' ? body.description.trim() : '';
      if (!description) {
        return NextResponse.json({ success: false, error: 'description cannot be empty.' }, { status: 400 });
      }
      data.description = description;
    }

    if (body.categoryId !== undefined) {
      const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';
      if (!categoryId) {
        return NextResponse.json({ success: false, error: 'categoryId cannot be empty.' }, { status: 400 });
      }
      const cat = await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } });
      if (!cat) {
        return NextResponse.json({ success: false, error: 'Referenced categoryId does not exist.' }, { status: 400 });
      }
      data.category = { connect: { id: categoryId } };
    }

    const effectiveBasePrice =
      body.basePrice !== undefined ? Number(body.basePrice) : Number(existing.basePrice);
    if (body.basePrice !== undefined) {
      if (!Number.isFinite(effectiveBasePrice) || effectiveBasePrice < 0) {
        return NextResponse.json(
          { success: false, error: 'basePrice must be a valid non-negative number.' },
          { status: 400 }
        );
      }
      data.basePrice = new Prisma.Decimal(effectiveBasePrice.toFixed(2));
    }

    if (body.discountedPrice !== undefined) {
      if (body.discountedPrice === null || body.discountedPrice === '') {
        data.discountedPrice = null;
      } else {
        const dp = Number(body.discountedPrice);
        if (!Number.isFinite(dp) || dp < 0 || dp > effectiveBasePrice) {
          return NextResponse.json(
            { success: false, error: 'discountedPrice must be between 0 and basePrice.' },
            { status: 400 }
          );
        }
        data.discountedPrice = new Prisma.Decimal(dp.toFixed(2));
      }
    } else if (body.basePrice !== undefined && existing.discountedPrice !== null) {
      if (Number(existing.discountedPrice) > effectiveBasePrice) {
        return NextResponse.json(
          { success: false, error: 'Existing discountedPrice exceeds new basePrice.' },
          { status: 400 }
        );
      }
    }

    const effectiveValidity =
      body.validityType !== undefined
        ? (typeof body.validityType === 'string' ? body.validityType.trim() : '')
        : existing.validityType;
    if (body.validityType !== undefined) {
      if (!VALID_VALIDITY_TYPES.has(effectiveValidity)) {
        return NextResponse.json({ success: false, error: 'Invalid validityType.' }, { status: 400 });
      }
      data.validityType = effectiveValidity as ValidityType;
    }

    if (effectiveValidity === ValidityType.CUSTOM_DAYS) {
      const rawDays = body.customDays !== undefined ? body.customDays : existing.customDays;
      const parsedDays = Number(rawDays);
      if (!Number.isInteger(parsedDays) || parsedDays <= 0) {
        return NextResponse.json(
          { success: false, error: 'customDays must be a positive integer when validityType is CUSTOM_DAYS.' },
          { status: 400 }
        );
      }
      if (body.customDays !== undefined) data.customDays = parsedDays;
    } else if (body.validityType !== undefined) {
      data.customDays = null;
    }

    if (body.bannerUrl !== undefined) {
      if (body.bannerUrl === null || String(body.bannerUrl).trim() === '') {
        data.bannerUrl = null;
      } else {
        const rawUrl = String(body.bannerUrl).trim();
        if (!isSafeUrl(rawUrl)) {
          return NextResponse.json(
            { success: false, error: 'bannerUrl must be a valid http(s):// URL or single-slash relative path.' },
            { status: 400 }
          );
        }
        data.bannerUrl = rawUrl;
      }
    }

    if (body.isFeatured !== undefined) {
      if (typeof body.isFeatured !== 'boolean') {
        return NextResponse.json({ success: false, error: 'isFeatured must be a boolean.' }, { status: 400 });
      }
      data.isFeatured = body.isFeatured;
    }

    if (body.isPublished !== undefined) {
      if (typeof body.isPublished !== 'boolean') {
        return NextResponse.json({ success: false, error: 'isPublished must be a boolean.' }, { status: 400 });
      }
      data.isPublished = body.isPublished;
    }

    if (body.learningOutcomes !== undefined) {
      if (!Array.isArray(body.learningOutcomes)) {
        return NextResponse.json({ success: false, error: 'learningOutcomes must be an array of strings.' }, { status: 400 });
      }
      data.learningOutcomes = body.learningOutcomes
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim());
    }

    const updated = await prisma.course.update({
      where: { id: courseId },
      data,
      include: {
        category: { select: { id: true, name: true, slug: true } },
      },
    });

    const clientIp = resolveClientIp(req);
    await logAuditEvent({
      adminId: auth.user.id,
      action: 'UPDATE_COURSE',
      entityType: 'Course',
      entityId: updated.id,
      oldValues: {
        title: existing.title,
        slug: existing.slug,
        isPublished: existing.isPublished,
        isFeatured: existing.isFeatured,
      },
      newValues: {
        title: updated.title,
        slug: updated.slug,
        isPublished: updated.isPublished,
        isFeatured: updated.isFeatured,
      },
      ipAddress: clientIp.auditIp,
      userAgent: req.headers?.get?.('user-agent') ?? null,
    });

    return NextResponse.json({ success: true, course: updated });
  } catch (error) {
    console.error('Super Admin update course error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update course.' }, { status: 500 });
  }
}

/**
 * DELETE: Soft-delete a course via RecycleBinService after checking purchased-content protections.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const courseId = typeof params?.id === 'string' ? params.id.trim() : '';
  if (!courseId) {
    return NextResponse.json({ success: false, error: 'Course ID is required.' }, { status: 400 });
  }

  try {
    const clientIp = resolveClientIp(req);
    const userAgent = req.headers?.get?.('user-agent') ?? null;

    const outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Course" WHERE id = ${courseId} AND "deletedAt" IS NULL FOR UPDATE
      `;
      if (locked.length === 0) {
        return { kind: 'not_found' as const };
      }

      const [activeEntitlements, activeOrders] = await Promise.all([
        tx.entitlement.count({
          where: { courseId, isActive: true },
        }),
        tx.order.count({
          where: {
            courseId,
            status: { in: [OrderStatus.SUCCESSFUL, OrderStatus.VERIFICATION_PENDING] },
          },
        }),
      ]);

      if (activeEntitlements > 0 || activeOrders > 0) {
        return { kind: 'conflict' as const };
      }

      const result = await softDeleteEntity({
        entityType: 'Course',
        entityId: courseId,
        adminId: auth.user.id,
        ipAddress: clientIp.auditIp,
        userAgent,
        tx,
      });

      return { kind: 'deleted' as const, recycleBinId: result.id };
    });

    if (outcome.kind === 'not_found') {
      return NextResponse.json({ success: false, error: 'Course not found.' }, { status: 404 });
    }
    if (outcome.kind === 'conflict') {
      return NextResponse.json(
        {
          success: false,
          error:
            'Cannot delete course with active student entitlements or successful/pending-verification orders. Unpublish it instead.',
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Course moved to Recycle Bin (30-day retention).',
      recycleBinId: outcome.recycleBinId,
    });
  } catch (error) {
    console.error('Super Admin soft-delete course error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete course.' }, { status: 500 });
  }
}
