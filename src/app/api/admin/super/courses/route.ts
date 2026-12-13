import { NextRequest, NextResponse } from 'next/server';
import { Prisma, ValidityType } from '@prisma/client';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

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
 * GET: List all non-deleted courses for Super Admin management.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const [courses, categories] = await Promise.all([
      prisma.course.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        include: {
          category: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
          _count: {
            select: {
              subjects: true,
              orders: true,
              entitlements: true,
            },
          },
        },
      }),
      prisma.category.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true },
      }),
    ]);

    return NextResponse.json({
      success: true,
      courses,
      categories,
      count: courses.length,
    });
  } catch (error) {
    console.error('Super Admin courses list error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to retrieve courses.' },
      { status: 500 }
    );
  }
}

/**
 * POST: Create a new course for Super Admin management.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const categoryId = typeof body.categoryId === 'string' ? body.categoryId.trim() : '';

    if (!title || !slug || !description || !categoryId) {
      return NextResponse.json(
        { success: false, error: 'title, slug, description, and categoryId are required.' },
        { status: 400 }
      );
    }

    const basePriceNum = Number(body.basePrice);
    if (!Number.isFinite(basePriceNum) || basePriceNum < 0) {
      return NextResponse.json(
        { success: false, error: 'basePrice must be a valid non-negative number.' },
        { status: 400 }
      );
    }

    let discountedPriceNum: number | null = null;
    if (body.discountedPrice !== undefined && body.discountedPrice !== null && body.discountedPrice !== '') {
      discountedPriceNum = Number(body.discountedPrice);
      if (!Number.isFinite(discountedPriceNum) || discountedPriceNum < 0 || discountedPriceNum > basePriceNum) {
        return NextResponse.json(
          { success: false, error: 'discountedPrice must be between 0 and basePrice.' },
          { status: 400 }
        );
      }
    }

    const validityTypeRaw =
      typeof body.validityType === 'string' && body.validityType.trim()
        ? body.validityType.trim()
        : ValidityType.YEAR_1;
    if (!VALID_VALIDITY_TYPES.has(validityTypeRaw)) {
      return NextResponse.json({ success: false, error: 'Invalid validityType.' }, { status: 400 });
    }
    const validityType = validityTypeRaw as ValidityType;

    let customDays: number | null = null;
    if (validityType === ValidityType.CUSTOM_DAYS) {
      const parsedDays = Number(body.customDays);
      if (!Number.isInteger(parsedDays) || parsedDays <= 0) {
        return NextResponse.json(
          { success: false, error: 'customDays must be a positive integer when validityType is CUSTOM_DAYS.' },
          { status: 400 }
        );
      }
      customDays = parsedDays;
    }

    let bannerUrl: string | null = null;
    if (body.bannerUrl !== undefined && body.bannerUrl !== null && String(body.bannerUrl).trim() !== '') {
      const rawUrl = String(body.bannerUrl).trim();
      if (!isSafeUrl(rawUrl)) {
        return NextResponse.json(
          { success: false, error: 'bannerUrl must be a valid http(s):// URL or single-slash relative path.' },
          { status: 400 }
        );
      }
      bannerUrl = rawUrl;
    }

    const isFeatured = typeof body.isFeatured === 'boolean' ? body.isFeatured : false;
    const isPublished = typeof body.isPublished === 'boolean' ? body.isPublished : false;
    const learningOutcomes = Array.isArray(body.learningOutcomes)
      ? body.learningOutcomes.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
      : [];

    const [category, existingSlug] = await Promise.all([
      prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } }),
      prisma.course.findUnique({ where: { slug }, select: { id: true } }),
    ]);

    if (!category) {
      return NextResponse.json({ success: false, error: 'Referenced categoryId does not exist.' }, { status: 400 });
    }
    if (existingSlug) {
      return NextResponse.json({ success: false, error: 'A course with this slug already exists.' }, { status: 409 });
    }

    const created = await prisma.course.create({
      data: {
        title,
        slug,
        description,
        categoryId,
        bannerUrl,
        isFeatured,
        isPublished,
        basePrice: new Prisma.Decimal(basePriceNum.toFixed(2)),
        discountedPrice: discountedPriceNum !== null ? new Prisma.Decimal(discountedPriceNum.toFixed(2)) : null,
        validityType,
        customDays,
        learningOutcomes,
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
      },
    });

    const clientIp = resolveClientIp(req);
    await logAuditEvent({
      adminId: auth.user.id,
      action: 'CREATE_COURSE',
      entityType: 'Course',
      entityId: created.id,
      newValues: {
        id: created.id,
        title: created.title,
        slug: created.slug,
        categoryId: created.categoryId,
        isPublished: created.isPublished,
      },
      ipAddress: clientIp.auditIp,
      userAgent: req.headers?.get?.('user-agent') ?? null,
    });

    return NextResponse.json({ success: true, course: created }, { status: 201 });
  } catch (error) {
    console.error('Super Admin create course error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create course.' }, { status: 500 });
  }
}
