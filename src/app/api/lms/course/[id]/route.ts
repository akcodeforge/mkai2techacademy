import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkCourseScope, getAuthorizedSubjectIds, requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { EntitlementService } from '@/lib/services/entitlementService';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const courseId = params.id;

    if (auth.user.role === UserRole.BATCH_ADMIN) {
      const hasCourseAccess = await checkCourseScope(auth.user.id, auth.user.role, courseId);
      if (!hasCourseAccess) {
        return NextResponse.json(
          { error: 'Forbidden: You do not have an assigned batch relationship for this course.' },
          { status: 403 }
        );
      }
    } else if (auth.user.role === UserRole.STUDENT) {
      const entitlement = await EntitlementService.checkEntitlement(auth.user.id, 'COURSE', courseId);
      if (!entitlement.hasAccess) {
        return NextResponse.json(
          {
            error: 'Access Denied: You do not have an active enrollment for this course.',
            reason: entitlement.reason,
            isEnrolled: false,
            isExpired: entitlement.isExpired,
          },
          { status: 403 }
        );
      }
    }

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        category: { select: { name: true } },
        subjects: {
          orderBy: { order: 'asc' },
          include: {
            chapters: {
              orderBy: { order: 'asc' },
              include: {
                topics: {
                  orderBy: { order: 'asc' },
                  include: {
                    lectures: {
                      where: { isPublished: true, deletedAt: null },
                      orderBy: { order: 'asc' },
                      include: {
                        materials: true,
                        progressRecords: {
                          where: { userId: auth.user.id },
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
    });

    if (!course) {
      return NextResponse.json({ error: 'Course not found.' }, { status: 404 });
    }

    const allowedSubjectIds = await getAuthorizedSubjectIds(auth.user.id, auth.user.role, {
      courseId,
    });
    const scopedCourse =
      allowedSubjectIds === null
        ? course
        : {
            ...course,
            subjects: course.subjects.filter((s) => allowedSubjectIds.has(s.id)),
          };

    // Compute progress
    const progress = await EntitlementService.getProductProgress(auth.user.id, 'COURSE', courseId);

    return NextResponse.json({
      success: true,
      isEnrolled: true,
      progress,
      course: scopedCourse,
    });
  } catch (error: any) {
    console.error('LMS course hierarchy error:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve course hierarchy', details: error.message },
      { status: 500 }
    );
  }
}
