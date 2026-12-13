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

    // 1. Fetch user & student profile
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        avatarUrl: true,
        studentProfile: {
          select: {
            mobile: true,
            city: true,
            state: true,
            referralCode: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // 2. Fetch active entitlements
    const entitlements = await prisma.entitlement.findMany({
      where: {
        userId,
        isActive: true,
        expiresAt: { gt: new Date() },
      },
      include: {
        course: {
          include: {
            category: { select: { name: true } },
          },
        },
        batch: {
          include: {
            category: { select: { name: true } },
            announcements: {
              orderBy: { createdAt: 'desc' },
              take: 3,
            },
          },
        },
      },
      orderBy: { startsAt: 'desc' },
    });

    // 3. Process enrolled courses with progress
    const enrolledCourses = [];
    for (const ent of entitlements.filter((e) => e.productType === 'COURSE' && e.course)) {
      const course = ent.course!;
      const progress = await EntitlementService.getProductProgress(userId, 'COURSE', course.id);
      enrolledCourses.push({
        id: course.id,
        title: course.title,
        slug: course.slug,
        category: course.category.name,
        bannerUrl: course.bannerUrl,
        expiresAt: ent.expiresAt,
        totalLectures: progress.totalLectures,
        completedLectures: progress.completedLectures,
        progressPercentage: progress.progressPercentage,
      });
    }

    // 4. Process enrolled batches with progress
    const enrolledBatches = [];
    const batchAnnouncements: any[] = [];
    for (const ent of entitlements.filter((e) => e.productType === 'BATCH' && e.batch)) {
      const batch = ent.batch!;
      const progress = await EntitlementService.getProductProgress(userId, 'BATCH', batch.id);
      enrolledBatches.push({
        id: batch.id,
        name: batch.name,
        slug: batch.slug,
        category: batch.category.name,
        targetExam: batch.targetExam,
        startDate: batch.startDate,
        endDate: batch.endDate,
        expiresAt: ent.expiresAt,
        totalLectures: progress.totalLectures,
        completedLectures: progress.completedLectures,
        progressPercentage: progress.progressPercentage,
      });

      if (batch.announcements) {
        batch.announcements.forEach((a) => {
          batchAnnouncements.push({
            ...a,
            batchName: batch.name,
          });
        });
      }
    }

    // 5. Resume Learning: Find last watched lecture
    const lastProgress = await prisma.lectureProgress.findFirst({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: {
        lecture: {
          include: {
            topic: {
              include: {
                chapter: {
                  include: {
                    subject: {
                      include: {
                        course: { select: { id: true, title: true, slug: true } },
                        batch: { select: { id: true, name: true, slug: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    let continueLearning = null;
    if (lastProgress && lastProgress.lecture && lastProgress.lecture.isPublished) {
      const lec = lastProgress.lecture;
      const courseOrBatchTitle =
        lec.topic?.chapter?.subject?.course?.title ||
        lec.topic?.chapter?.subject?.batch?.name ||
        'Enrolled Curriculum';
      const duration = lec.durationSec || 1;
      const pct = Math.min(100, Math.round((lastProgress.lastPositionSec / duration) * 100));

      continueLearning = {
        lectureId: lec.id,
        lectureTitle: lec.title,
        courseOrBatchTitle,
        durationSec: lec.durationSec,
        lastPositionSec: lastProgress.lastPositionSec,
        progressPercentage: pct,
        isCompleted: lastProgress.isCompleted,
        updatedAt: lastProgress.updatedAt,
      };
    }

    // 6. Recent Daily Lectures (Lectures published across enrolled curriculum)
    const enrolledCourseIds = enrolledCourses.map((c) => c.id);
    const enrolledBatchIds = enrolledBatches.map((b) => b.id);

    const recentLectures = await prisma.lecture.findMany({
      where: {
        isPublished: true,
        deletedAt: null,
        topic: {
          chapter: {
            subject: {
              OR: [
                { courseId: { in: enrolledCourseIds } },
                { batchId: { in: enrolledBatchIds } },
              ],
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        id: true,
        title: true,
        durationSec: true,
        createdAt: true,
        isDemo: true,
        topic: {
          select: {
            title: true,
            chapter: {
              select: {
                title: true,
                subject: {
                  select: {
                    title: true,
                    course: { select: { title: true } },
                    batch: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    // 7. Study Materials across published enrolled lectures
    const enrolledLectureIds = await prisma.lecture.findMany({
      where: {
        isPublished: true,
        deletedAt: null,
        topic: {
          chapter: {
            subject: {
              OR: [
                { courseId: { in: enrolledCourseIds } },
                { batchId: { in: enrolledBatchIds } },
              ],
            },
          },
        },
      },
      select: { id: true },
    });

    const studyMaterials = await prisma.material.findMany({
      where: {
        lectureId: { in: enrolledLectureIds.map((l) => l.id) },
      },
      take: 6,
      orderBy: { createdAt: 'desc' },
      include: {
        lecture: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });

    // 8. Unread notifications count
    const unreadNotificationsCount = await prisma.notification.count({
      where: { userId, isRead: false },
    });

    // 9. Active tickets count
    const activeTicketsCount = await prisma.ticket.count({
      where: {
        studentId: userId,
        status: { in: ['OPEN', 'IN_PROGRESS'] },
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        user,
        continueLearning,
        enrolledCourses,
        enrolledBatches,
        dailyNewLectures: recentLectures,
        studyMaterials,
        announcements: batchAnnouncements,
        unreadNotificationsCount,
        activeTicketsCount,
      },
    });
  } catch (error: any) {
    console.error('Student dashboard error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve student dashboard data', details: error.message },
      { status: 500 }
    );
  }
}
