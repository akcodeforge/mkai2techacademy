import { Prisma } from '@prisma/client';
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
  tx?: Prisma.TransactionClient;
}

export async function softDeleteEntity(params: SoftDeleteParams) {
  const { entityType, entityId, adminId, ipAddress, userAgent, tx } = params;
  const db = tx ?? prisma;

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
    snapshot = await db.course.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Course with id ${entityId} not found.`);
    await db.course.update({ where: { id: entityId }, data: { deletedAt: now } });
  } else if (normType === 'batch') {
    snapshot = await db.batch.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Batch with id ${entityId} not found.`);
    await db.batch.update({ where: { id: entityId }, data: { deletedAt: now } });
  } else if (normType === 'lecture') {
    snapshot = await db.lecture.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Lecture with id ${entityId} not found.`);
    await db.lecture.update({ where: { id: entityId }, data: { deletedAt: now } });
  } else if (normType === 'material') {
    snapshot = await db.material.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Material with id ${entityId} not found.`);
    await db.material.delete({ where: { id: entityId } });
  } else if (normType === 'faculty') {
    snapshot = await db.faculty.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Faculty with id ${entityId} not found.`);
    await db.faculty.delete({ where: { id: entityId } });
  } else if (normType === 'testimonial') {
    snapshot = await db.testimonial.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Testimonial with id ${entityId} not found.`);
    await db.testimonial.delete({ where: { id: entityId } });
  } else if (normType === 'faq') {
    snapshot = await db.fAQ.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`FAQ with id ${entityId} not found.`);
    await db.fAQ.delete({ where: { id: entityId } });
  } else if (normType === 'announcementpopup') {
    snapshot = await db.announcementPopup.findUnique({ where: { id: entityId } });
    if (!snapshot) throw new Error(`Announcement Popup with id ${entityId} not found.`);
    await db.announcementPopup.delete({ where: { id: entityId } });
  } else {
    throw new Error(`Unsupported entity type '${entityType}' for soft deletion.`);
  }

  // 3. Store in RecycleBinItem with 30-day expiry
  const recycleItem = await db.recycleBinItem.create({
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
    tx,
  });

  return recycleItem;
}

export async function restoreEntity(recycleBinId: string, adminId: string, ipAddress?: string | null, userAgent?: string | null) {
  return prisma.$transaction(async (tx) => {
    const item = await tx.recycleBinItem.findUnique({
      where: { id: recycleBinId },
    });

    if (!item) {
      throw new Error('Item not found in Recycle Bin.');
    }

    const snapshot = (typeof item.snapshot === 'string' ? JSON.parse(item.snapshot) : item.snapshot) as any;
    const normType = item.entityType.toLowerCase();

    if (normType === 'course') {
      await tx.course.update({
        where: { id: item.entityId },
        data: { deletedAt: null },
      });
    } else if (normType === 'batch') {
      await tx.batch.update({
        where: { id: item.entityId },
        data: { deletedAt: null },
      });
    } else if (normType === 'lecture') {
      await tx.lecture.update({
        where: { id: item.entityId },
        data: { deletedAt: null },
      });
    } else if (normType === 'material') {
      await tx.material.create({ data: snapshot });
    } else if (normType === 'faculty') {
      await tx.faculty.create({ data: snapshot });
    } else if (normType === 'testimonial') {
      await tx.testimonial.create({ data: snapshot });
    } else if (normType === 'faq') {
      await tx.fAQ.create({ data: snapshot });
    } else if (normType === 'announcementpopup') {
      await tx.announcementPopup.create({ data: snapshot });
    } else {
      throw new Error(`Cannot restore unsupported entity type: ${item.entityType}`);
    }

    // Remove from recycle bin only after restoration succeeds
    await tx.recycleBinItem.delete({
      where: { id: recycleBinId },
    });

    // Log AuditEvent inside the same transaction
    await logAuditEvent({
      adminId,
      action: 'ENTITY_RESTORED',
      entityType: item.entityType,
      entityId: item.entityId,
      newValues: snapshot,
      ipAddress,
      userAgent,
      tx,
    });

    return { success: true, restoredEntity: snapshot };
  });
}

export async function purgeRecycleBinItem(recycleBinId: string, adminId: string, ipAddress?: string | null, userAgent?: string | null) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "RecycleBinItem" WHERE id = ${recycleBinId} FOR UPDATE
    `;
    if (locked.length === 0) {
      throw new Error('Item not found in Recycle Bin.');
    }

    const item = await tx.recycleBinItem.findUnique({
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

    const normType = item.entityType.toLowerCase();
    let entityRetained = false;

    if (normType === 'lecture') {
      await tx.lecture.delete({ where: { id: item.entityId } });
    } else if (normType === 'course') {
      const [orderCount, entitlementCount] = await Promise.all([
        tx.order.count({ where: { courseId: item.entityId } }),
        tx.entitlement.count({ where: { courseId: item.entityId } }),
      ]);
      if (orderCount === 0 && entitlementCount === 0) {
        await tx.course.delete({ where: { id: item.entityId } });
      } else {
        entityRetained = true;
      }
    } else if (normType === 'batch') {
      const [orderCount, entitlementCount] = await Promise.all([
        tx.order.count({ where: { batchId: item.entityId } }),
        tx.entitlement.count({ where: { batchId: item.entityId } }),
      ]);
      if (orderCount === 0 && entitlementCount === 0) {
        await tx.batch.delete({ where: { id: item.entityId } });
      } else {
        entityRetained = true;
      }
    }

    await logAuditEvent({
      adminId,
      action: entityRetained ? 'RECYCLE_BIN_PURGED_ENTITY_RETAINED' : 'PERMANENT_DELETION',
      entityType: item.entityType,
      entityId: item.entityId,
      oldValues: { snapshot: item.snapshot },
      ...(entityRetained
        ? {
            newValues: {
              recycleBinId,
              entityRetained: true,
              reason: 'HISTORICAL_ORDER_OR_ENTITLEMENT_DEPENDENCY',
            },
          }
        : {}),
      ipAddress,
      userAgent,
      tx,
    });

    await tx.recycleBinItem.delete({
      where: { id: recycleBinId },
    });

    return { success: true, entityRetained };
  });
}
