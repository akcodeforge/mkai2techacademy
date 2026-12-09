import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { EntitlementService } from '@/lib/services/entitlementService';

/**
 * Secure Backend Entitlement-Gated PDF Resource Endpoint
 * PRD §9 & Security: PDFs are never exposed via unrestricted public storage URLs.
 * Access requires verified student enrollment in the course or batch.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const materialId = params.id;

    const material = await prisma.material.findUnique({
      where: { id: materialId },
      include: {
        lecture: {
          include: {
            topic: {
              include: {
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
        },
      },
    });

    if (!material || !material.lecture) {
      if (auth.user.role === UserRole.SUPER_ADMIN) {
        return NextResponse.json({ error: 'Material not found.' }, { status: 404 });
      }
      return NextResponse.json(
        {
          error: 'Access Denied: You do not have permission or active enrollment for this study material.',
          isEnrolled: false,
        },
        { status: 403 }
      );
    }

    const lecture = material.lecture;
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
          error: 'Access Denied: You do not have permission or active enrollment for this study material.',
          isEnrolled: false,
        },
        { status: 403 }
      );
    }

    // Serve secure document metadata and rendered slide content
    return NextResponse.json({
      success: true,
      material: {
        id: material.id,
        title: material.title,
        fileSizeMb: material.fileSizeMb,
        lectureId: material.lectureId,
        lectureTitle: lecture.title,
        viewMode: 'VIEW_ONLY',
        accessTimestamp: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('Secure material delivery error:', error);
    return NextResponse.json(
      { error: 'Failed to access material', details: error.message },
      { status: 500 }
    );
  }
}
