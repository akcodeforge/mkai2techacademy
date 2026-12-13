import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { EntitlementService } from '@/lib/services/entitlementService';

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    const userId = auth.user.id;

    // Fetch all active entitlements
    const entitlements = await prisma.entitlement.findMany({
      where: {
        userId,
        isActive: true,
      },
      include: {
        course: {
          include: {
            category: { select: { name: true } },
            subjects: {
              include: {
                chapters: {
                  include: {
                    topics: {
                      include: {
                        lectures: {
                          where: { isPublished: true, deletedAt: null },
                          select: { id: true, title: true, durationSec: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        batch: {
          include: {
            category: { select: { name: true } },
            subjects: {
              include: {
                chapters: {
                  include: {
                    topics: {
                      include: {
                        lectures: {
                          where: { isPublished: true, deletedAt: null },
                          select: { id: true, title: true, durationSec: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { startsAt: 'desc' },
    });

    const courses = [];
    const batches = [];

    for (const ent of entitlements) {
      if (ent.productType === 'COURSE' && ent.course) {
        const c = ent.course;
        const progress = await EntitlementService.getProductProgress(userId, 'COURSE', c.id);
        courses.push({
          id: c.id,
          title: c.title,
          slug: c.slug,
          description: c.description,
          bannerUrl: c.bannerUrl,
          category: c.category.name,
          startsAt: ent.startsAt,
          expiresAt: ent.expiresAt,
          isExpired: ent.expiresAt < new Date(),
          totalLectures: progress.totalLectures,
          completedLectures: progress.completedLectures,
          progressPercentage: progress.progressPercentage,
          subjectsCount: c.subjects.length,
        });
      } else if (ent.productType === 'BATCH' && ent.batch) {
        const b = ent.batch;
        const progress = await EntitlementService.getProductProgress(userId, 'BATCH', b.id);
        batches.push({
          id: b.id,
          name: b.name,
          slug: b.slug,
          description: b.description,
          category: b.category.name,
          targetExam: b.targetExam,
          startDate: b.startDate,
          endDate: b.endDate,
          startsAt: ent.startsAt,
          expiresAt: ent.expiresAt,
          isExpired: ent.expiresAt < new Date(),
          totalLectures: progress.totalLectures,
          completedLectures: progress.completedLectures,
          progressPercentage: progress.progressPercentage,
          subjectsCount: b.subjects.length,
        });
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        courses,
        batches,
      },
    });
  } catch (error: any) {
    console.error('Error fetching enrolled courses:', error);
    return NextResponse.json(
      { error: 'Failed to fetch enrolled courses', details: error.message },
      { status: 500 }
    );
  }
}
