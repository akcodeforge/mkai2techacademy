import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q') || '';
    const selectedCategory = searchParams.get('category') || '';
    const selectedPrice = searchParams.get('price') || '';
    const selectedValidity = searchParams.get('validity') || '';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '6', 10)));

    const where: any = {
      isPublished: true,
      deletedAt: null,
    };

    if (query) {
      where.OR = [
        { title: { contains: query } },
        { description: { contains: query } },
      ];
    }

    if (selectedCategory) {
      where.category = {
        slug: selectedCategory,
      };
    }

    if (selectedValidity) {
      where.validityType = selectedValidity;
    }

    if (selectedPrice) {
      if (selectedPrice === 'under_5k') {
        where.basePrice = { lte: 5000 };
      } else if (selectedPrice === '5k_to_10k') {
        where.basePrice = { gte: 5000, lte: 10000 };
      } else if (selectedPrice === 'above_10k') {
        where.basePrice = { gte: 10000 };
      }
    }

    const total = await prisma.course.count({ where });
    const totalPages = Math.ceil(total / limit) || 1;

    const courses = await prisma.course.findMany({
      where,
      include: {
        category: true,
      },
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({
      success: true,
      data: courses,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to fetch courses.' },
      { status: 500 }
    );
  }
}
