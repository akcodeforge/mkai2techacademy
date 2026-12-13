import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();
    const status = (searchParams.get('status') || '').trim();
    const courseId = (searchParams.get('courseId') || '').trim();
    const batchId = (searchParams.get('batchId') || '').trim();
    const dateFrom = (searchParams.get('dateFrom') || '').trim();
    const dateTo = (searchParams.get('dateTo') || '').trim();
    const exportAll = searchParams.get('export') === 'all';
    const limit = exportAll ? 5000 : Math.min(Math.max(Number(searchParams.get('limit') || 25), 1), 100);
    const offset = exportAll ? 0 : Math.max(Number(searchParams.get('offset') || 0), 0);

    const where: Prisma.UserWhereInput = {
      role: UserRole.STUDENT,
      deletedAt: null,
    };

    if (q) {
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { id: { contains: q, mode: 'insensitive' } },
        { studentProfile: { mobile: { contains: q, mode: 'insensitive' } } },
      ];
    }

    if (status === 'active') where.isActive = true;
    if (status === 'inactive') where.isActive = false;

    if (courseId) {
      where.entitlements = { some: { courseId, isActive: true } };
    }
    if (batchId) {
      where.entitlements = { some: { batchId, isActive: true } };
    }

    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(dateFrom);
      if (dateTo) {
        const end = new Date(dateTo);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    const [students, totalCount, courses, batches] = await Promise.all([
      prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        select: {
          id: true,
          name: true,
          email: true,
          avatarUrl: true,
          isActive: true,
          createdAt: true,
          studentProfile: {
            select: {
              mobile: true,
              city: true,
              state: true,
              referralCode: true,
            },
          },
          _count: {
            select: {
              entitlements: { where: { isActive: true } },
              orders: true,
              ticketsRaised: true,
            },
          },
        },
      }),
      prisma.user.count({ where }),
      prisma.course.findMany({
        where: { deletedAt: null },
        orderBy: { title: 'asc' },
        select: { id: true, title: true },
      }),
      prisma.batch.findMany({
        where: { deletedAt: null },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    ]);

    return NextResponse.json({
      success: true,
      students,
      totalCount,
      limit,
      offset,
      courses,
      batches,
    });
  } catch (error) {
    console.error('Super Admin students list error:', error);
    return NextResponse.json({ error: 'Failed to load students.' }, { status: 500 });
  }
}
