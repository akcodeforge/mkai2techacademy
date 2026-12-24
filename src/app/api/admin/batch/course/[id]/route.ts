import { NextRequest, NextResponse } from 'next/server';
import { VideoProvider } from '@prisma/client';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

export const dynamic = 'force-dynamic';

async function requireCourseAccess(req: NextRequest, courseId: string) {
  const auth = await requireAuth(req, [UserRole.BATCH_ADMIN, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  if (!courseId) {
    return NextResponse.json({ success: false, error: 'Course ID is required.' }, { status: 400 });
  }

  if (auth.user.role === UserRole.BATCH_ADMIN) {
    const assignment = await prisma.courseTeacherAssignment.findFirst({
      where: { courseId, adminProfile: { userId: auth.user.id } },
      select: { id: true },
    });
    if (!assignment) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: You are not assigned to this course.' },
        { status: 403 }
      );
    }
  }

  const course = await prisma.course.findFirst({
    where: { id: courseId, deletedAt: null },
    select: { id: true },
  });
  if (!course) {
    return NextResponse.json({ success: false, error: 'Course not found.' }, { status: 404 });
  }

  return auth;
}

/**
 * GET /api/admin/batch/course/[id]
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const courseId = typeof params?.id === 'string' ? params.id.trim() : '';
  const auth = await requireCourseAccess(req, courseId);
  if (auth instanceof NextResponse) return auth;

  try {
    const course = await prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
      select: {
        id: true,
        title: true,
        slug: true,
        description: true,
        isPublished: true,
        category: { select: { name: true } },
        subjects: {
          orderBy: { order: 'asc' },
          select: {
            id: true,
            title: true,
            order: true,
            chapters: {
              orderBy: { order: 'asc' },
              select: {
                id: true,
                title: true,
                order: true,
                topics: {
                  orderBy: { order: 'asc' },
                  select: {
                    id: true,
                    title: true,
                    order: true,
                    lectures: {
                      orderBy: { order: 'asc' },
                      select: {
                        id: true,
                        title: true,
                        durationSec: true,
                        isPublished: true,
                        videoId: true,
                        order: true,
                        materials: {
                          select: {
                            id: true,
                            title: true,
                            fileKey: true,
                            fileSizeMb: true,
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
      },
    });

    if (!course) {
      return NextResponse.json({ success: false, error: 'Course not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, course });
  } catch (error) {
    console.error('Fetch course content error:', error);
    return NextResponse.json({ success: false, error: 'Failed to load course content.' }, { status: 500 });
  }
}

/**
 * POST /api/admin/batch/course/[id]
 * Create Subject, Chapter, Topic, Lecture, or Material within an assigned course.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const courseId = typeof params?.id === 'string' ? params.id.trim() : '';
  const auth = await requireCourseAccess(req, courseId);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const entityType = typeof body.entityType === 'string' ? body.entityType.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!entityType || !title) {
      return NextResponse.json({ success: false, error: 'entityType and title are required.' }, { status: 400 });
    }

    const clientIp = resolveClientIp(req);
    const userAgent = req.headers?.get?.('user-agent') ?? null;

    if (entityType === 'Subject') {
      const created = await prisma.subject.create({
        data: { title, courseId, order: Number(body.order) || 0 },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'CREATE_SUBJECT', entityType: 'Subject', entityId: created.id, newValues: created, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: created }, { status: 201 });
    }

    if (entityType === 'Chapter') {
      const subjectId = typeof body.subjectId === 'string' ? body.subjectId.trim() : '';
      const subject = await prisma.subject.findFirst({ where: { id: subjectId, courseId }, select: { id: true } });
      if (!subject) return NextResponse.json({ success: false, error: 'Subject not found in this course.' }, { status: 404 });
      const created = await prisma.chapter.create({
        data: { title, subjectId, order: Number(body.order) || 0 },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'CREATE_CHAPTER', entityType: 'Chapter', entityId: created.id, newValues: created, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: created }, { status: 201 });
    }

    if (entityType === 'Topic') {
      const chapterId = typeof body.chapterId === 'string' ? body.chapterId.trim() : '';
      const chapter = await prisma.chapter.findFirst({ where: { id: chapterId, subject: { courseId } }, select: { id: true } });
      if (!chapter) return NextResponse.json({ success: false, error: 'Chapter not found in this course.' }, { status: 404 });
      const created = await prisma.topic.create({
        data: { title, chapterId, order: Number(body.order) || 0 },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'CREATE_TOPIC', entityType: 'Topic', entityId: created.id, newValues: created, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: created }, { status: 201 });
    }

    if (entityType === 'Lecture') {
      const topicId = typeof body.topicId === 'string' ? body.topicId.trim() : '';
      const topic = await prisma.topic.findFirst({ where: { id: topicId, chapter: { subject: { courseId } } }, select: { id: true } });
      if (!topic) return NextResponse.json({ success: false, error: 'Topic not found in this course.' }, { status: 404 });
      const videoId = typeof body.videoId === 'string' && body.videoId.trim() ? body.videoId.trim() : 'pending';
      const created = await prisma.lecture.create({
        data: {
          title,
          topicId,
          videoId,
          videoProvider: VideoProvider.YOUTUBE,
          durationSec: Number(body.durationSec) || 0,
          isPublished: typeof body.isPublished === 'boolean' ? body.isPublished : true,
          order: Number(body.order) || 0,
        },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'CREATE_LECTURE', entityType: 'Lecture', entityId: created.id, newValues: created, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: created }, { status: 201 });
    }

    if (entityType === 'Material') {
      const lectureId = typeof body.lectureId === 'string' ? body.lectureId.trim() : '';
      const fileUrl = typeof body.fileUrl === 'string' ? body.fileUrl.trim() : '';
      if (!fileUrl) return NextResponse.json({ success: false, error: 'fileUrl is required for Material.' }, { status: 400 });
      const lecture = await prisma.lecture.findFirst({ where: { id: lectureId, topic: { chapter: { subject: { courseId } } } }, select: { id: true } });
      if (!lecture) return NextResponse.json({ success: false, error: 'Lecture not found in this course.' }, { status: 404 });
      const created = await prisma.material.create({
        data: { title, lectureId, fileKey: fileUrl, fileSizeMb: Number(body.fileSizeMb) || 0 },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'CREATE_MATERIAL', entityType: 'Material', entityId: created.id, newValues: created, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: created }, { status: 201 });
    }

    return NextResponse.json({ success: false, error: 'Unsupported entityType.' }, { status: 400 });
  } catch (error) {
    console.error('Course curriculum POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create course content item.' }, { status: 500 });
  }
}

/**
 * PUT /api/admin/batch/course/[id]
 * Update Subject, Chapter, Topic, Lecture, or Material within an assigned course.
 */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const courseId = typeof params?.id === 'string' ? params.id.trim() : '';
  const auth = await requireCourseAccess(req, courseId);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const entityType = typeof body?.entityType === 'string' ? body.entityType.trim() : '';
    const entityId = typeof body?.entityId === 'string' ? body.entityId.trim() : '';
    if (!entityType || !entityId) {
      return NextResponse.json({ success: false, error: 'entityType and entityId are required.' }, { status: 400 });
    }

    const clientIp = resolveClientIp(req);
    const userAgent = req.headers?.get?.('user-agent') ?? null;

    if (entityType === 'Subject') {
      const existing = await prisma.subject.findFirst({ where: { id: entityId, courseId } });
      if (!existing) return NextResponse.json({ success: false, error: 'Subject not found in this course.' }, { status: 404 });
      const updated = await prisma.subject.update({
        where: { id: entityId },
        data: {
          ...(typeof body?.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(body?.order !== undefined ? { order: Number(body.order) || 0 } : {}),
        },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'UPDATE_SUBJECT', entityType: 'Subject', entityId, newValues: updated, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: updated });
    }

    if (entityType === 'Chapter') {
      const existing = await prisma.chapter.findFirst({ where: { id: entityId, subject: { courseId } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Chapter not found in this course.' }, { status: 404 });
      const updated = await prisma.chapter.update({
        where: { id: entityId },
        data: {
          ...(typeof body?.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(body?.order !== undefined ? { order: Number(body.order) || 0 } : {}),
        },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'UPDATE_CHAPTER', entityType: 'Chapter', entityId, newValues: updated, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: updated });
    }

    if (entityType === 'Topic') {
      const existing = await prisma.topic.findFirst({ where: { id: entityId, chapter: { subject: { courseId } } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Topic not found in this course.' }, { status: 404 });
      const updated = await prisma.topic.update({
        where: { id: entityId },
        data: {
          ...(typeof body?.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(body?.order !== undefined ? { order: Number(body.order) || 0 } : {}),
        },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'UPDATE_TOPIC', entityType: 'Topic', entityId, newValues: updated, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: updated });
    }

    if (entityType === 'Lecture') {
      const existing = await prisma.lecture.findFirst({ where: { id: entityId, topic: { chapter: { subject: { courseId } } } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Lecture not found in this course.' }, { status: 404 });
      const updated = await prisma.lecture.update({
        where: { id: entityId },
        data: {
          ...(typeof body?.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(typeof body?.videoId === 'string' && body.videoId.trim() ? { videoId: body.videoId.trim() } : {}),
          ...(typeof body?.isPublished === 'boolean' ? { isPublished: body.isPublished } : {}),
          ...(body?.durationSec !== undefined ? { durationSec: Number(body.durationSec) || 0 } : {}),
          ...(body?.order !== undefined ? { order: Number(body.order) || 0 } : {}),
        },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'UPDATE_LECTURE', entityType: 'Lecture', entityId, newValues: updated, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: updated });
    }

    if (entityType === 'Material') {
      const existing = await prisma.material.findFirst({ where: { id: entityId, lecture: { topic: { chapter: { subject: { courseId } } } } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Material not found in this course.' }, { status: 404 });
      const updated = await prisma.material.update({
        where: { id: entityId },
        data: {
          ...(typeof body?.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(typeof body?.fileUrl === 'string' && body.fileUrl.trim() ? { fileKey: body.fileUrl.trim() } : {}),
        },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'UPDATE_MATERIAL', entityType: 'Material', entityId, newValues: updated, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: updated });
    }

    return NextResponse.json({ success: false, error: 'Unsupported entityType.' }, { status: 400 });
  } catch (error) {
    console.error('Course curriculum PUT error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update course content item.' }, { status: 500 });
  }
}

/**
 * DELETE /api/admin/batch/course/[id]?entityType=...&entityId=...
 */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const courseId = typeof params?.id === 'string' ? params.id.trim() : '';
  const auth = await requireCourseAccess(req, courseId);
  if (auth instanceof NextResponse) return auth;

  const entityType = (req.nextUrl.searchParams.get('entityType') || '').trim();
  const entityId = (req.nextUrl.searchParams.get('entityId') || '').trim();
  if (!entityType || !entityId) {
    return NextResponse.json({ success: false, error: 'entityType and entityId are required.' }, { status: 400 });
  }

  const clientIp = resolveClientIp(req);
  const userAgent = req.headers?.get?.('user-agent') ?? null;

  try {
    if (entityType === 'Material') {
      const existing = await prisma.material.findFirst({ where: { id: entityId, lecture: { topic: { chapter: { subject: { courseId } } } } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Material not found in this course.' }, { status: 404 });
      await prisma.material.delete({ where: { id: entityId } });
      await logAuditEvent({ adminId: auth.user.id, action: 'DELETE_MATERIAL', entityType: 'Material', entityId, oldValues: existing, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true });
    }

    if (entityType === 'Lecture') {
      const existing = await prisma.lecture.findFirst({ where: { id: entityId, topic: { chapter: { subject: { courseId } } } }, include: { _count: { select: { materials: true, progressRecords: true } } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Lecture not found in this course.' }, { status: 404 });
      if (existing._count.progressRecords > 0) {
        return NextResponse.json({ success: false, error: 'Cannot delete lecture with student progress records. Unpublish it instead.' }, { status: 409 });
      }
      await prisma.lecture.delete({ where: { id: entityId } });
      await logAuditEvent({ adminId: auth.user.id, action: 'DELETE_LECTURE', entityType: 'Lecture', entityId, oldValues: { title: existing.title }, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true });
    }

    if (entityType === 'Topic') {
      const existing = await prisma.topic.findFirst({ where: { id: entityId, chapter: { subject: { courseId } } }, include: { _count: { select: { lectures: true } } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Topic not found in this course.' }, { status: 404 });
      if (existing._count.lectures > 0) return NextResponse.json({ success: false, error: 'Remove all lectures in this topic before deleting it.' }, { status: 409 });
      await prisma.topic.delete({ where: { id: entityId } });
      await logAuditEvent({ adminId: auth.user.id, action: 'DELETE_TOPIC', entityType: 'Topic', entityId, oldValues: { title: existing.title }, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true });
    }

    if (entityType === 'Chapter') {
      const existing = await prisma.chapter.findFirst({ where: { id: entityId, subject: { courseId } }, include: { _count: { select: { topics: true } } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Chapter not found in this course.' }, { status: 404 });
      if (existing._count.topics > 0) return NextResponse.json({ success: false, error: 'Remove all topics in this chapter before deleting it.' }, { status: 409 });
      await prisma.chapter.delete({ where: { id: entityId } });
      await logAuditEvent({ adminId: auth.user.id, action: 'DELETE_CHAPTER', entityType: 'Chapter', entityId, oldValues: { title: existing.title }, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true });
    }

    if (entityType === 'Subject') {
      const existing = await prisma.subject.findFirst({ where: { id: entityId, courseId }, include: { _count: { select: { chapters: true } } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Subject not found in this course.' }, { status: 404 });
      if (existing._count.chapters > 0) return NextResponse.json({ success: false, error: 'Remove all chapters in this subject before deleting it.' }, { status: 409 });
      await prisma.subject.delete({ where: { id: entityId } });
      await logAuditEvent({ adminId: auth.user.id, action: 'DELETE_SUBJECT', entityType: 'Subject', entityId, oldValues: { title: existing.title }, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: 'Unsupported entityType.' }, { status: 400 });
  } catch (error) {
    console.error('Course curriculum DELETE error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete course content item.' }, { status: 500 });
  }
}
