import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const wishlists = await prisma.wishlist.findMany({
      where: { userId: auth.user.id },
      include: {
        course: {
          include: { category: { select: { name: true } } },
        },
        batch: {
          include: { category: { select: { name: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const items = wishlists.map((w) => ({
      id: w.id,
      productType: w.courseId ? 'COURSE' : 'BATCH',
      course: w.course
        ? {
            id: w.course.id,
            title: w.course.title,
            slug: w.course.slug,
            description: w.course.description,
            bannerUrl: w.course.bannerUrl,
            basePrice: w.course.basePrice,
            discountedPrice: w.course.discountedPrice,
            category: w.course.category.name,
          }
        : null,
      batch: w.batch
        ? {
            id: w.batch.id,
            name: w.batch.name,
            slug: w.batch.slug,
            description: w.batch.description,
            targetExam: w.batch.targetExam,
            basePrice: w.batch.basePrice,
            discountedPrice: w.batch.discountedPrice,
            category: w.batch.category.name,
          }
        : null,
      createdAt: w.createdAt,
    }));

    return NextResponse.json({ success: true, data: items });
  } catch (error: any) {
    console.error('Wishlist fetch error:', error);
    return NextResponse.json({ error: 'Failed to fetch wishlist', details: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { courseId, batchId } = body;

    if (!courseId && !batchId) {
      return NextResponse.json(
        { error: 'Must provide either courseId or batchId to add to wishlist.' },
        { status: 400 }
      );
    }

    let wishlist;
    if (courseId) {
      wishlist = await prisma.wishlist.upsert({
        where: {
          userId_courseId: {
            userId: auth.user.id,
            courseId,
          },
        },
        create: {
          userId: auth.user.id,
          courseId,
        },
        update: {},
      });
    } else {
      wishlist = await prisma.wishlist.upsert({
        where: {
          userId_batchId: {
            userId: auth.user.id,
            batchId,
          },
        },
        create: {
          userId: auth.user.id,
          batchId,
        },
        update: {},
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Item added to wishlist successfully.',
      wishlist,
    });
  } catch (error: any) {
    console.error('Wishlist add error:', error);
    return NextResponse.json({ error: 'Failed to add to wishlist', details: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const courseId = searchParams.get('courseId');
    const batchId = searchParams.get('batchId');

    if (id) {
      await prisma.wishlist.deleteMany({
        where: { id, userId: auth.user.id },
      });
    } else if (courseId) {
      await prisma.wishlist.deleteMany({
        where: { courseId, userId: auth.user.id },
      });
    } else if (batchId) {
      await prisma.wishlist.deleteMany({
        where: { batchId, userId: auth.user.id },
      });
    } else {
      return NextResponse.json(
        { error: 'Must provide id, courseId, or batchId to remove from wishlist.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Item removed from wishlist successfully.',
    });
  } catch (error: any) {
    console.error('Wishlist remove error:', error);
    return NextResponse.json({ error: 'Failed to remove from wishlist', details: error.message }, { status: 500 });
  }
}
