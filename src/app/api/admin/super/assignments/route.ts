import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

type AssignmentType = 'COURSE' | 'BATCH';

/**
 * GET /api/admin/super/assignments
 * Unified Batch Admin / Teacher Assignments (SUPER_ADMIN only):
 * - Canonical batch model: AdminBatchAssignment
 * - Canonical course model: CourseTeacherAssignment
 * - Returns ALL active BATCH_ADMIN accounts, ALL courses, and ALL batches.
 */
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const [admins, courses, batches] = await Promise.all([
      prisma.user.findMany({
        where: {
          role: UserRole.BATCH_ADMIN,
          isActive: true,
          deletedAt: null,
          adminProfile: { isNot: null },
        },
        select: {
          id: true,
          name: true,
          email: true,
          adminProfile: { select: { id: true } },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.course.findMany({
        select: {
          id: true,
          title: true,
          slug: true,
          isPublished: true,
          deletedAt: true,
          teacherAssignments: {
            select: {
              id: true,
              adminProfileId: true,
              assignedAt: true,
              adminProfile: {
                select: {
                  id: true,
                  user: { select: { id: true, name: true, email: true, isActive: true } },
                },
              },
            },
            orderBy: { assignedAt: 'asc' },
          },
        },
        orderBy: { title: 'asc' },
      }),
      prisma.batch.findMany({
        select: {
          id: true,
          name: true,
          slug: true,
          isPublished: true,
          deletedAt: true,
          adminAssignments: {
            select: {
              id: true,
              adminProfileId: true,
              assignedAt: true,
              adminProfile: {
                select: {
                  id: true,
                  user: { select: { id: true, name: true, email: true, isActive: true } },
                },
              },
            },
            orderBy: { assignedAt: 'asc' },
          },
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    return NextResponse.json({
      success: true,
      counts: {
        admins: admins.length,
        courses: courses.length,
        batches: batches.length,
      },
      admins: admins.map((a) => ({
        userId: a.id,
        adminProfileId: a.adminProfile!.id,
        name: a.name,
        email: a.email,
      })),
      courses,
      batches,
    });
  } catch (error) {
    console.error('List assignments error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load assignments.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/super/assignments
 * Body: { type: 'COURSE' | 'BATCH', adminProfileId: string, targetId: string }
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => null)) as {
      type?: unknown;
      adminProfileId?: unknown;
      targetId?: unknown;
    } | null;

    const type = body?.type as AssignmentType;
    const adminProfileId = typeof body?.adminProfileId === 'string' ? body.adminProfileId.trim() : '';
    const targetId = typeof body?.targetId === 'string' ? body.targetId.trim() : '';

    if ((type !== 'COURSE' && type !== 'BATCH') || !adminProfileId || !targetId) {
      return NextResponse.json(
        { success: false, error: 'type (COURSE or BATCH), adminProfileId, and targetId are required.' },
        { status: 400 }
      );
    }

    const adminProfile = await prisma.adminProfile.findUnique({
      where: { id: adminProfileId },
      select: {
        id: true,
        user: { select: { id: true, role: true, isActive: true, deletedAt: true } },
      },
    });
    if (
      !adminProfile ||
      !adminProfile.user ||
      !adminProfile.user.isActive ||
      adminProfile.user.deletedAt !== null ||
      adminProfile.user.role !== UserRole.BATCH_ADMIN
    ) {
      return NextResponse.json(
        { success: false, error: 'Eligible active BATCH_ADMIN profile not found.' },
        { status: 400 }
      );
    }

    const clientIp = resolveClientIp(req);

    if (type === 'BATCH') {
      const batch = await prisma.batch.findUnique({
        where: { id: targetId },
        select: { id: true, name: true },
      });
      if (!batch) {
        return NextResponse.json({ success: false, error: 'Batch not found.' }, { status: 404 });
      }
      const existing = await prisma.adminBatchAssignment.findUnique({
        where: { adminProfileId_batchId: { adminProfileId, batchId: targetId } },
      });
      if (existing) {
        return NextResponse.json(
          { success: false, error: 'Batch Admin / Teacher is already assigned to this batch.' },
          { status: 409 }
        );
      }
      const created = await prisma.$transaction(async (tx) => {
        const assignment = await tx.adminBatchAssignment.create({
          data: { adminProfileId, batchId: targetId },
        });
        await logAuditEvent({
          adminId: auth.user.id,
          action: 'ASSIGN_BATCH_ADMIN',
          entityType: 'AdminBatchAssignment',
          entityId: assignment.id,
          newValues: { adminProfileId, batchId: targetId, batchName: batch.name },
          ipAddress: clientIp.auditIp,
          userAgent: req.headers?.get?.('user-agent') ?? null,
          tx,
        });
        return assignment;
      });
      return NextResponse.json({ success: true, assignment: created }, { status: 201 });
    }

    // type === 'COURSE'
    const course = await prisma.course.findUnique({
      where: { id: targetId },
      select: { id: true, title: true },
    });
    if (!course) {
      return NextResponse.json({ success: false, error: 'Course not found.' }, { status: 404 });
    }
    const existing = await prisma.courseTeacherAssignment.findUnique({
      where: { adminProfileId_courseId: { adminProfileId, courseId: targetId } },
    });
    if (existing) {
      return NextResponse.json(
        { success: false, error: 'Batch Admin / Teacher is already assigned to this course.' },
        { status: 409 }
      );
    }
    const created = await prisma.$transaction(async (tx) => {
      const assignment = await tx.courseTeacherAssignment.create({
        data: { adminProfileId, courseId: targetId },
      });
      await logAuditEvent({
        adminId: auth.user.id,
        action: 'ASSIGN_COURSE_TEACHER',
        entityType: 'CourseTeacherAssignment',
        entityId: assignment.id,
        newValues: { adminProfileId, courseId: targetId, courseTitle: course.title },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent') ?? null,
        tx,
      });
      return assignment;
    });
    return NextResponse.json({ success: true, assignment: created }, { status: 201 });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json({ success: false, error: 'Duplicate assignment rejected.' }, { status: 409 });
    }
    console.error('Create assignment error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create assignment.' }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/super/assignments?type=COURSE|BATCH&id=<assignmentId>
 */
export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const url = req.nextUrl;
  const type = url.searchParams.get('type') as AssignmentType | null;
  const id = (url.searchParams.get('id') || '').trim();

  if ((type !== 'COURSE' && type !== 'BATCH') || !id) {
    return NextResponse.json(
      { success: false, error: 'Valid type (COURSE or BATCH) and id are required.' },
      { status: 400 }
    );
  }

  const clientIp = resolveClientIp(req);

  try {
    if (type === 'BATCH') {
      const existing = await prisma.adminBatchAssignment.findUnique({ where: { id } });
      if (!existing) {
        return NextResponse.json({ success: false, error: 'Batch assignment not found.' }, { status: 404 });
      }
      await prisma.$transaction(async (tx) => {
        await tx.adminBatchAssignment.delete({ where: { id } });
        await logAuditEvent({
          adminId: auth.user.id,
          action: 'REMOVE_BATCH_ADMIN_ASSIGNMENT',
          entityType: 'AdminBatchAssignment',
          entityId: id,
          oldValues: { adminProfileId: existing.adminProfileId, batchId: existing.batchId },
          ipAddress: clientIp.auditIp,
          userAgent: req.headers?.get?.('user-agent') ?? null,
          tx,
        });
      });
      return NextResponse.json({ success: true });
    }

    const existing = await prisma.courseTeacherAssignment.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Course assignment not found.' }, { status: 404 });
    }
    await prisma.$transaction(async (tx) => {
      await tx.courseTeacherAssignment.delete({ where: { id } });
      await logAuditEvent({
        adminId: auth.user.id,
        action: 'REMOVE_COURSE_TEACHER_ASSIGNMENT',
        entityType: 'CourseTeacherAssignment',
        entityId: id,
        oldValues: { adminProfileId: existing.adminProfileId, courseId: existing.courseId },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent') ?? null,
        tx,
      });
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete assignment error:', error);
    return NextResponse.json({ success: false, error: 'Failed to remove assignment.' }, { status: 500 });
  }
}
