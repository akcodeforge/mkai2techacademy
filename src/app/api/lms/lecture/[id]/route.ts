import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { EntitlementService } from '@/lib/services/entitlementService';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const lectureId = params.id;

    const lecture = await prisma.lecture.findFirst({
      where: { id: lectureId, deletedAt: null },
      include: {
        materials: true,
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
            lectures: {
              where: { isPublished: true },
              orderBy: { order: 'asc' },
              select: { id: true, title: true, order: true },
            },
          },
        },
      },
    });

    if (!lecture) {
      if (auth.user.role === UserRole.SUPER_ADMIN) {
        return NextResponse.json({ error: 'Lecture not found.' }, { status: 404 });
      }
      return NextResponse.json(
        {
          error: 'Access Denied: You do not have permission or active enrollment to access this lecture.',
          isEnrolled: false,
          isDemo: false,
        },
        { status: 403 }
      );
    }

    // Access Check (includes STUDENT publication gate before public/entitlement checks)
    const access = await EntitlementService.checkLectureAccess(auth.user.id, auth.user.role, {
      isDemo: lecture.isDemo,
      isFreeLearning: lecture.isFreeLearning,
      isPublished: lecture.isPublished,
      subjectId: lecture.topic.chapter.subjectId,
      courseId: lecture.topic.chapter.subject.courseId,
      batchId: lecture.topic.chapter.subject.batchId,
    });

    if (!access.hasAccess) {
      return NextResponse.json(
        {
          error: 'Access Denied: You do not have permission or active enrollment to access this lecture.',
          isEnrolled: false,
          isDemo: false,
        },
        { status: 403 }
      );
    }

    // Get student's progress record
    const progress = await prisma.lectureProgress.findUnique({
      where: {
        userId_lectureId: {
          userId: auth.user.id,
          lectureId,
        },
      },
    });

    // Find next and previous lectures in topic
    const topicLectures = lecture.topic.lectures;
    const currentIndex = topicLectures.findIndex((l) => l.id === lectureId);
    const prevLecture = currentIndex > 0 ? topicLectures[currentIndex - 1] : null;
    const nextLecture =
      currentIndex >= 0 && currentIndex < topicLectures.length - 1
        ? topicLectures[currentIndex + 1]
        : null;

    return NextResponse.json({
      success: true,
      viewer: {
        id: auth.user.id,
        email: auth.user.email,
        name: auth.user.name,
        role: auth.user.role,
      },
      lecture: {
        id: lecture.id,
        title: lecture.title,
        videoProvider: lecture.videoProvider,
        videoId: lecture.videoId,
        durationSec: lecture.durationSec,
        isDemo: lecture.isDemo,
        isFreeLearning: lecture.isFreeLearning,
        topicTitle: lecture.topic.title,
        chapterTitle: lecture.topic.chapter.title,
        subjectTitle: lecture.topic.chapter.subject.title,
        courseTitle: lecture.topic.chapter.subject.course?.title || null,
        batchName: lecture.topic.chapter.subject.batch?.name || null,
        courseId: lecture.topic.chapter.subject.courseId,
        batchId: lecture.topic.chapter.subject.batchId,
        materials: lecture.materials,
      },
      progress: progress || {
        lastPositionSec: 0,
        maxPositionSec: 0,
        isCompleted: false,
      },
      navigation: {
        prevLecture,
        nextLecture,
      },
    });
  } catch (error: any) {
    console.error('Lecture load error:', error);
    return NextResponse.json(
      { error: 'Failed to load lecture', details: error.message },
      { status: 500 }
    );
  }
}
