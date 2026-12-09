import prisma from '@/lib/prisma';
import { logAuditEvent } from '@/lib/audit/auditLogger';

export const PROTECTED_ENTITIES = [
  'Order',
  'Payment',
  'Invoice',
  'CreditNote',
  'Refund',
  'Entitlement',
  'Certificate',
  'AuditEvent',
];

export const ALLOWED_SOFT_DELETE_ENTITIES = [
  'Course',
  'Batch',
  'Lecture',
  'Material',
  'Faculty',
  'Testimonial',
  'FAQ',
  'AnnouncementPopup',
  'BatchAnnouncement',
];

export interface SoftDeleteParams {
  entityType: string;
  entityId: string;
  adminId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function softDeleteEntity(params: SoftDeleteParams) {
  const { entityType, entityId, adminId, ipAddress, userAgent } = params;

  // 1. Mandatory Check: Never delete protected financial and legal records
  if (PROTECTED_ENTITIES.map((e) => e.toLowerCase()).includes(entityType.toLowerCase())) {
    throw new Error(
      `Statutory Protection Violation: '${entityType}' is a protected legal/financial record and cannot be deleted.`
    );
  }

  // 2. Fetch entity snapshot before deletion
  let snapshot: any = null;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30-day retention

  const normType = entityType.toLowerCase();

  if (normType === 'course') {
    snapshot = await prisma.course.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Course with id ${entityId} not found.`);
    await prisma.course.delete({ where: { id: entityId } });
  } else if (normType === 'batch') {
    snapshot = await prisma.batch.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Batch with id ${entityId} not found.`);
    await prisma.batch.delete({ where: { id: entityId } });
  } else if (normType === 'lecture') {
    snapshot = await prisma.lecture.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Lecture with id ${entityId} not found.`);
    await prisma.lecture.delete({ where: { id: entityId } });
  } else if (normType === 'material') {
    snapshot = await prisma.material.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Material with id ${entityId} not found.`);
    await prisma.material.delete({ where: { id: entityId } });
  } else if (normType === 'faculty') {
    snapshot = await prisma.faculty.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Faculty with id ${entityId} not found.`);
    await prisma.faculty.delete({ where: { id: entityId } });
  } else if (normType === 'testimonial') {
    snapshot = await prisma.testimonial.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Testimonial with id ${entityId} not found.`);
    await prisma.testimonial.delete({ where: { id: entityId } });
  } else if (normType === 'faq') {
    snapshot = await prisma.fAQ.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`FAQ with id ${entityId} not found.`);
    await prisma.fAQ.delete({ where: { id: entityId } });
  } else if (normType === 'announcementpopup') {
    snapshot = await prisma.announcementPopup.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Announcement Popup with id ${entityId} not found.`);
    await prisma.announcementPopup.delete({ where: { id: entityId } });
  } else {
    throw new Error(`Unsupported entity type '${entityType}' for soft deletion.`);
  }

  // 3. Store in RecycleBinItem with 30-day expiry
  const recycleItem = await prisma.recycleBinItem.create({
    data: {
      entityType,
      entityId,
      snapshot: JSON.stringify(snapshot),
      deletedBy: adminId,
      deletedAt: now,
      expiresAt,
    },
  });

  // 4. Log AuditEvent
  await logAuditEvent({
    adminId,
    action: 'SOFT_DELETION',
    entityType,
    entityId,
    oldValues: snapshot,
    newValues: { recycleBinId: recycleItem.id, expiresAt },
    ipAddress,
    userAgent,
  });

  return recycleItem;
}

export async function restoreEntity(recycleBinId: string, adminId: string, ipAddress?: string | null, userAgent?: string | null) {
  const item = await prisma.recycleBinItem.findUnique({
    where: { id: recycleBinId },
  });

  if (!item) {
    throw new Error('Item not found in Recycle Bin.');
  }

  const snapshot = (typeof item.snapshot === 'string' ? JSON.parse(item.snapshot) : item.snapshot) as any;
  const normType = item.entityType.toLowerCase();

  if (normType === 'course') {
    await prisma.course.create({ data: snapshot });
  } else if (normType === 'batch') {
    await prisma.batch.create({ data: snapshot });
  } else if (normType === 'lecture') {
    await prisma.lecture.create({ data: snapshot });
  } else if (normType === 'material') {
    await prisma.material.create({ data: snapshot });
  } else if (normType === 'faculty') {
    await prisma.faculty.create({ data: snapshot });
  } else if (normType === 'testimonial') {
    await prisma.testimonial.create({ data: snapshot });
  } else if (normType === 'faq') {
    await prisma.fAQ.create({ data: snapshot });
  } else if (normType === 'announcementpopup') {
    await prisma.announcementPopup.create({ data: snapshot });
  } else {
    throw new Error(`Cannot restore unsupported entity type: ${item.entityType}`);
  }

  // Remove from recycle bin
  await prisma.recycleBinItem.delete({
    where: { id: recycleBinId },
  });

  // Log AuditEvent
  await logAuditEvent({
    adminId,
    action: 'ENTITY_RESTORED',
    entityType: item.entityType,
    entityId: item.entityId,
    newValues: snapshot,
    ipAddress,
    userAgent,
  });

  return { success: true, restoredEntity: snapshot };
}

export async function purgeRecycleBinItem(recycleBinId: string, adminId: string, ipAddress?: string | null, userAgent?: string | null) {
  const item = await prisma.recycleBinItem.findUnique({
    where: { id: recycleBinId },
  });

  if (!item) {
    throw new Error('Item not found in Recycle Bin.');
  }

  // Strict 30-day retention enforcement: Prevent premature permanent purge
  const now = new Date();
  if (now < item.expiresAt) {
    const daysLeft = Math.ceil((item.expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    throw new Error(
      `Retention Policy Violation: Premature purge rejected. This item is protected under the 30-day retention policy and cannot be permanently purged until the retention period expires (${daysLeft} days remaining).`
    );
  }

  // Log permanent deletion AuditEvent before destroying
  await logAuditEvent({
    adminId,
    action: 'PERMANENT_DELETION',
    entityType: item.entityType,
    entityId: item.entityId,
    oldValues: { snapshot: item.snapshot },
    ipAddress,
    userAgent,
  });

  await prisma.recycleBinItem.delete({
    where: { id: recycleBinId },
  });

  return { success: true };
}
