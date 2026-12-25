import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { EntitlementService } from '@/lib/services/entitlementService';

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { lectureId, lastPositionSec, isCompleted: manualCompleted } = body;
    const isManualToggle = typeof manualCompleted === 'boolean';

    if (!lectureId || (!isManualToggle && (typeof lastPositionSec !== 'number' || lastPositionSec < 0))) {
      return NextResponse.json(
        { error: 'Valid lectureId and non-negative lastPositionSec (or boolean isCompleted) are required.' },
        { status: 400 }
      );
    }

    const lecture = await prisma.lecture.findFirst({
      where: { id: lectureId },
      select: {
        id: true,
        durationSec: true,
        isDemo: true,
        isFreeLearning: true,
        isPublished: true,
        topic: {
          select: {
            chapter: {
              select: {
                subjectId: true,
                subject: {
                  select: {
                    courseId: true,
                    batchId: true,
                  },
                },
              },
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
        { error: 'Access Denied: You do not have permission or active enrollment for this lecture.' },
        { status: 403 }
      );
    }

    const access = await EntitlementService.checkLectureAccess(auth.user.id, auth.user.role, {
      isDemo: lecture.isDemo,
      isFreeLearning: lecture.isFreeLearning,
      isPublished: lecture.isPublished,
      subjectId: lecture.topic?.chapter?.subjectId,
      courseId: lecture.topic?.chapter?.subject?.courseId,
      batchId: lecture.topic?.chapter?.subject?.batchId,
    });

    if (!access.hasAccess) {
      return NextResponse.json(
        { error: 'Access Denied: You do not have permission or active enrollment for this lecture.' },
        { status: 403 }
      );
    }

    const duration = lecture.durationSec || 1;

    // Fetch existing progress
    const existing = await prisma.lectureProgress.findUnique({
      where: {
        userId_lectureId: {
          userId: auth.user.id,
          lectureId,
        },
      },
    });

    const resolvedPosition =
      typeof lastPositionSec === 'number' && lastPositionSec >= 0
        ? Math.floor(lastPositionSec)
        : existing?.lastPositionSec || 0;
    // PRD §9: 100% playback marks a lecture complete automatically; manual toggle sets explicit status
    const isNowEligibleForCompletion = resolvedPosition >= duration;
    const isAlreadyCompleted = existing?.isCompleted || false;
    const isCompleted = isManualToggle
      ? manualCompleted
      : isAlreadyCompleted || isNowEligibleForCompletion;
    const maxPosition = Math.max(existing?.maxPositionSec || 0, resolvedPosition);

    const updated = await prisma.lectureProgress.upsert({
      where: {
        userId_lectureId: {
          userId: auth.user.id,
          lectureId,
        },
      },
      create: {
        userId: auth.user.id,
        lectureId,
        lastPositionSec: resolvedPosition,
        maxPositionSec: maxPosition,
        isCompleted,
        completedAt: isCompleted ? new Date() : null,
      },
      update: {
        lastPositionSec: resolvedPosition,
        maxPositionSec: maxPosition,
        isCompleted,
        completedAt: isManualToggle
          ? manualCompleted
            ? isAlreadyCompleted
              ? existing?.completedAt ?? new Date()
              : new Date()
            : null
          : isCompleted && !isAlreadyCompleted
          ? new Date()
          : undefined,
      },
    });

    return NextResponse.json({
      success: true,
      progress: updated,
      completionUnlocked: isCompleted && !isAlreadyCompleted,
    });
  } catch (error: any) {
    console.error('Progress update error:', error);
    return NextResponse.json(
      { error: 'Failed to update lecture progress', details: error.message },
      { status: 500 }
    );
  }
}
