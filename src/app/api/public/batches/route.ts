import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q') || '';
    const selectedCategory = searchParams.get('category') || '';
    const selectedExam = searchParams.get('exam') || '';
    const selectedPrice = searchParams.get('price') || '';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '6', 10)));

    const where: any = {
      isPublished: true,
    };

    if (query) {
      where.OR = [
        { name: { contains: query } },
        { description: { contains: query } },
        { targetExam: { contains: query } },
      ];
    }

    if (selectedCategory) {
      where.category = {
        slug: selectedCategory,
      };
    }

    if (selectedExam) {
      where.targetExam = selectedExam;
    }

    if (selectedPrice) {
      if (selectedPrice === 'under_10k') {
        where.basePrice = { lte: 10000 };
      } else if (selectedPrice === '10k_to_20k') {
        where.basePrice = { gte: 10000, lte: 20000 };
      } else if (selectedPrice === 'above_20k') {
        where.basePrice = { gte: 20000 };
      }
    }

    const total = await prisma.batch.count({ where });
    const totalPages = Math.ceil(total / limit) || 1;

    const batches = await prisma.batch.findMany({
      where,
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        targetExam: true,
        categoryId: true,
        isPublished: true,
        basePrice: true,
        discountedPrice: true,
        validityType: true,
        customDays: true,
        startDate: true,
        endDate: true,
        createdAt: true,
        category: {
          select: {
            id: true,
            name: true,
            slug: true,
            description: true,
          },
        },
        adminAssignments: {
          select: {
            id: true,
            batchId: true,
            adminProfile: {
              select: {
                designation: true,
                user: {
                  select: {
                    name: true,
                  },
                },
              },
            },
          },
        },
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
    });

    const sanitizedBatches = batches.map((batch) => ({
      id: batch.id,
      name: batch.name,
      slug: batch.slug,
      description: batch.description,
      targetExam: batch.targetExam,
      categoryId: batch.categoryId,
      isPublished: batch.isPublished,
      basePrice: batch.basePrice,
      discountedPrice: batch.discountedPrice,
      validityType: batch.validityType,
      customDays: batch.customDays,
      startDate: batch.startDate,
      endDate: batch.endDate,
      createdAt: batch.createdAt,
      category: batch.category
        ? {
            id: batch.category.id,
            name: batch.category.name,
            slug: batch.category.slug,
            description: batch.category.description,
          }
        : null,
      adminAssignments: Array.isArray(batch.adminAssignments)
        ? batch.adminAssignments.map((assignment) => ({
            id: assignment.id,
            batchId: assignment.batchId,
            adminProfile: {
              designation: assignment.adminProfile?.designation ?? null,
              user: {
                name: assignment.adminProfile?.user?.name ?? 'Academic Faculty',
              },
            },
          }))
        : [],
    }));

    return NextResponse.json({
      success: true,
      data: sanitizedBatches,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Failed to fetch batches.' },
      { status: 500 }
    );
  }
}
