import { NextRequest, NextResponse } from 'next/server';
import { getAuthorizedSubjectIds, requireBatchAccess } from '@/lib/auth/rbac';
import prisma from '@/lib/prisma';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';

/**
 * GET: Retrieve batch content curriculum for an assigned batch
 * Enforces Batch Admin Scope! Unassigned Batch Admins get 403 Forbidden!
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const batchId = params.id;
  const auth = await requireBatchAccess(req, batchId);
  if (auth instanceof NextResponse) return auth;

  const batch = await prisma.batch.findUnique({
    where: { id: batchId },
    include: {
      subjects: {
        include: {
          chapters: {
            include: {
              topics: {
                include: {
                  lectures: {
                    where: { deletedAt: null },
                    include: {
                      materials: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      announcements: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!batch) {
    return NextResponse.json({ error: 'Batch not found' }, { status: 404 });
  }

  const allowedSubjectIds = await getAuthorizedSubjectIds(auth.user.id, auth.user.role, {
    batchId,
  });
  const scopedBatch =
    allowedSubjectIds === null
      ? batch
      : {
          ...batch,
          subjects: batch.subjects.filter((s) => allowedSubjectIds.has(s.id)),
        };

  return NextResponse.json({
    success: true,
    batch: scopedBatch,
    callerRole: auth.user.role,
  });
}

/**
 * POST: Create an announcement for this batch
 * Only assigned Batch Admins or Super Admins can post
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const batchId = params.id;
  const auth = await requireBatchAccess(req, batchId);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { title, content } = body;

    if (!title || !content) {
      return NextResponse.json({ error: 'Title and content are required' }, { status: 400 });
    }

    const announcement = await prisma.batchAnnouncement.create({
      data: {
        batchId,
        title,
        content,
      },
    });

    await logAuditEvent({
      adminId: auth.user.id,
      action: 'BATCH_ANNOUNCEMENT_CREATED',
      entityType: 'BatchAnnouncement',
      entityId: announcement.id,
      newValues: { batchId, title },
      ipAddress: resolveClientIp(req).auditIp,
      userAgent: req.headers.get('user-agent'),
    });

    return NextResponse.json({
      success: true,
      announcement,
      message: 'Batch announcement posted successfully.',
    });
  } catch (error: any) {
    return NextResponse.json({ error: 'Failed to post announcement', details: error.message }, { status: 500 });
  }
}
