import { NextRequest, NextResponse } from 'next/server';
import { VideoProvider } from '@prisma/client';
import { requireBatchAccess } from '@/lib/auth/rbac';
import prisma from '@/lib/prisma';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';
import { softDeleteEntity } from '@/lib/services/recycleBinService';

export const dynamic = 'force-dynamic';

/**
 * POST: Create Subject, Chapter, Topic, Lecture, or Material within an assigned batch.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const batchId = params.id;
  const auth = await requireBatchAccess(req, batchId);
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
      const created = await prisma.subject.create({ data: { title, batchId, order: Number(body.order) || 0 } });
      await logAuditEvent({ adminId: auth.user.id, action: 'CREATE_SUBJECT', entityType: 'Subject', entityId: created.id, newValues: created, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: created }, { status: 201 });
    }

    if (entityType === 'Chapter') {
      const subjectId = typeof body.subjectId === 'string' ? body.subjectId.trim() : '';
      const subject = await prisma.subject.findFirst({ where: { id: subjectId, batchId }, select: { id: true } });
      if (!subject) return NextResponse.json({ success: false, error: 'Subject not found in this batch.' }, { status: 404 });
      const created = await prisma.chapter.create({ data: { title, subjectId, order: Number(body.order) || 0 } });
      await logAuditEvent({ adminId: auth.user.id, action: 'CREATE_CHAPTER', entityType: 'Chapter', entityId: created.id, newValues: created, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: created }, { status: 201 });
    }

    if (entityType === 'Topic') {
      const chapterId = typeof body.chapterId === 'string' ? body.chapterId.trim() : '';
      const chapter = await prisma.chapter.findFirst({ where: { id: chapterId, subject: { batchId } }, select: { id: true } });
      if (!chapter) return NextResponse.json({ success: false, error: 'Chapter not found in this batch.' }, { status: 404 });
      const created = await prisma.topic.create({ data: { title, chapterId, order: Number(body.order) || 0 } });
      await logAuditEvent({ adminId: auth.user.id, action: 'CREATE_TOPIC', entityType: 'Topic', entityId: created.id, newValues: created, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: created }, { status: 201 });
    }

    if (entityType === 'Lecture') {
      const topicId = typeof body.topicId === 'string' ? body.topicId.trim() : '';
      const topic = await prisma.topic.findFirst({ where: { id: topicId, chapter: { subject: { batchId } } }, select: { id: true } });
      if (!topic) return NextResponse.json({ success: false, error: 'Topic not found in this batch.' }, { status: 404 });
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
      const lecture = await prisma.lecture.findFirst({ where: { id: lectureId, deletedAt: null, topic: { chapter: { subject: { batchId } } } }, select: { id: true } });
      if (!lecture) return NextResponse.json({ success: false, error: 'Lecture not found in this batch.' }, { status: 404 });
      const created = await prisma.material.create({
        data: { title, lectureId, fileKey: fileUrl, fileSizeMb: Number(body.fileSizeMb) || 0 },
      });
      await logAuditEvent({ adminId: auth.user.id, action: 'CREATE_MATERIAL', entityType: 'Material', entityId: created.id, newValues: created, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, item: created }, { status: 201 });
    }

    return NextResponse.json({ success: false, error: 'Unsupported entityType.' }, { status: 400 });
  } catch (error) {
    console.error('Batch curriculum POST error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create curriculum item.' }, { status: 500 });
  }
}

/**
 * PUT: Toggle Lecture publication or update title within an assigned batch.
 */
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const batchId = params.id;
  const auth = await requireBatchAccess(req, batchId);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const entityType = typeof body?.entityType === 'string' ? body.entityType.trim() : '';
    const entityId = typeof body?.entityId === 'string' ? body.entityId.trim() : '';
    if (!entityType || !entityId) {
      return NextResponse.json({ success: false, error: 'entityType and entityId are required.' }, { status: 400 });
    }

    if (entityType === 'Subject') {
      const existing = await prisma.subject.findFirst({ where: { id: entityId, batchId } });
      if (!existing) return NextResponse.json({ success: false, error: 'Subject not found in this batch.' }, { status: 404 });
      const updated = await prisma.subject.update({
        where: { id: entityId },
        data: {
          ...(typeof body?.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(body?.order !== undefined ? { order: Number(body.order) || 0 } : {}),
        },
      });
      return NextResponse.json({ success: true, item: updated });
    }

    if (entityType === 'Chapter') {
      const existing = await prisma.chapter.findFirst({ where: { id: entityId, subject: { batchId } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Chapter not found in this batch.' }, { status: 404 });
      const updated = await prisma.chapter.update({
        where: { id: entityId },
        data: {
          ...(typeof body?.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(body?.order !== undefined ? { order: Number(body.order) || 0 } : {}),
        },
      });
      return NextResponse.json({ success: true, item: updated });
    }

    if (entityType === 'Topic') {
      const existing = await prisma.topic.findFirst({ where: { id: entityId, chapter: { subject: { batchId } } } });
      if (!existing) return NextResponse.json({ success: false, error: 'Topic not found in this batch.' }, { status: 404 });
      const updated = await prisma.topic.update({
        where: { id: entityId },
        data: {
          ...(typeof body?.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(body?.order !== undefined ? { order: Number(body.order) || 0 } : {}),
        },
      });
      return NextResponse.json({ success: true, item: updated });
    }

    if (entityType === 'Lecture') {
      const existing = await prisma.lecture.findFirst({
        where: { id: entityId, deletedAt: null, topic: { chapter: { subject: { batchId } } } },
      });
      if (!existing) return NextResponse.json({ success: false, error: 'Lecture not found in this batch.' }, { status: 404 });
      const updated = await prisma.lecture.update({
        where: { id: entityId },
        data: {
          ...(typeof body?.title === 'string' && body.title.trim() ? { title: body.title.trim() } : {}),
          ...(typeof body?.isPublished === 'boolean' ? { isPublished: body.isPublished } : {}),
        },
      });
      return NextResponse.json({ success: true, item: updated });
    }

    return NextResponse.json({ success: false, error: 'Unsupported entityType for update.' }, { status: 400 });
  } catch (error) {
    console.error('Batch curriculum PUT error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update curriculum item.' }, { status: 500 });
  }
}

/**
 * DELETE: Soft-delete Lecture or Material within an assigned batch.
 */
export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const batchId = params.id;
  const auth = await requireBatchAccess(req, batchId);
  if (auth instanceof NextResponse) return auth;

  const entityType = req.nextUrl.searchParams.get('entityType') || '';
  const entityId = req.nextUrl.searchParams.get('entityId') || '';
  if (!entityType || !entityId) {
    return NextResponse.json({ success: false, error: 'entityType and entityId are required.' }, { status: 400 });
  }

  try {
    const clientIp = resolveClientIp(req);
    const userAgent = req.headers?.get?.('user-agent') ?? null;

    if (entityType === 'Subject') {
      const subject = await prisma.subject.findFirst({ where: { id: entityId, batchId }, include: { _count: { select: { chapters: true } } } });
      if (!subject) return NextResponse.json({ success: false, error: 'Subject not found in this batch.' }, { status: 404 });
      if (subject._count.chapters > 0) return NextResponse.json({ success: false, error: 'Cannot delete Subject with existing Chapters.' }, { status: 409 });
      await prisma.subject.delete({ where: { id: entityId } });
      await logAuditEvent({ adminId: auth.user.id, action: 'DELETE_SUBJECT', entityType: 'Subject', entityId, oldValues: subject, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, message: 'Subject deleted.' });
    }

    if (entityType === 'Chapter') {
      const chapter = await prisma.chapter.findFirst({ where: { id: entityId, subject: { batchId } }, include: { _count: { select: { topics: true } } } });
      if (!chapter) return NextResponse.json({ success: false, error: 'Chapter not found in this batch.' }, { status: 404 });
      if (chapter._count.topics > 0) return NextResponse.json({ success: false, error: 'Cannot delete Chapter with existing Topics.' }, { status: 409 });
      await prisma.chapter.delete({ where: { id: entityId } });
      await logAuditEvent({ adminId: auth.user.id, action: 'DELETE_CHAPTER', entityType: 'Chapter', entityId, oldValues: chapter, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, message: 'Chapter deleted.' });
    }

    if (entityType === 'Topic') {
      const topic = await prisma.topic.findFirst({ where: { id: entityId, chapter: { subject: { batchId } } }, include: { _count: { select: { lectures: true } } } });
      if (!topic) return NextResponse.json({ success: false, error: 'Topic not found in this batch.' }, { status: 404 });
      if (topic._count.lectures > 0) return NextResponse.json({ success: false, error: 'Cannot delete Topic with existing Lectures.' }, { status: 409 });
      await prisma.topic.delete({ where: { id: entityId } });
      await logAuditEvent({ adminId: auth.user.id, action: 'DELETE_TOPIC', entityType: 'Topic', entityId, oldValues: topic, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, message: 'Topic deleted.' });
    }

    if (entityType === 'Lecture') {
      const lecture = await prisma.lecture.findFirst({
        where: { id: entityId, deletedAt: null, topic: { chapter: { subject: { batchId } } } },
        select: { id: true },
      });
      if (!lecture) return NextResponse.json({ success: false, error: 'Lecture not found in this batch.' }, { status: 404 });
      await softDeleteEntity({ entityType: 'Lecture', entityId, adminId: auth.user.id, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, message: 'Lecture moved to Recycle Bin.' });
    }

    if (entityType === 'Material') {
      const material = await prisma.material.findFirst({
        where: { id: entityId, lecture: { topic: { chapter: { subject: { batchId } } } } },
        select: { id: true },
      });
      if (!material) return NextResponse.json({ success: false, error: 'Material not found in this batch.' }, { status: 404 });
      await softDeleteEntity({ entityType: 'Material', entityId, adminId: auth.user.id, ipAddress: clientIp.auditIp, userAgent });
      return NextResponse.json({ success: true, message: 'Material moved to Recycle Bin.' });
    }

    return NextResponse.json({ success: false, error: 'Unsupported entityType for deletion.' }, { status: 400 });
  } catch (error) {
    console.error('Batch curriculum DELETE error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete curriculum item.' }, { status: 500 });
  }
}
