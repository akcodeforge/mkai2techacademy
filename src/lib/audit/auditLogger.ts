import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { UserRole } from '@/lib/types';

export interface AuditLogParams {
  adminId: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValues?: any;
  newValues?: any;
  ipAddress?: string | null;
  userAgent?: string | null;
  tx?: Prisma.TransactionClient;
}

const SENSITIVE_ACTIONS = [
  'PERMANENT_DELETION',
  'REFUND_DECISION',
  'PERMISSION_CHANGE',
  'USER_ROLE_CHANGE',
  'GATEWAY_API_KEY_CHANGE',
  'MANUAL_ENROLMENT_OVERRIDE',
  'TWO_FACTOR_RESET',
  'CRITICAL_SETTING_CHANGE',
  'ADMIN_PASSWORD_CHANGED',
  'ADMIN_PASSWORD_RESET_ISSUED_BY_SUPER_ADMIN',
  'ADMIN_PASSWORD_RESET_COMPLETED',
  'ADMIN_RECOVERY_CODES_REGENERATED',
  'ADMIN_AUTH_RESET_BY_SUPER_ADMIN',
  'DEV_SUPER_ADMIN_BOOTSTRAP_2FA_RESET',
  'DEV_SUPER_ADMIN_PASSWORD_RECOVERY_RESET',
  'ADMIN_EMAIL_DOMAIN_CORRECTED',
  'AUTH_RATE_LIMIT_TRIGGERED',
  'TWO_FACTOR_CHALLENGE_REVOKED',
];

/**
 * Records an immutable administrative audit event
 */
export async function logAuditEvent(params: AuditLogParams) {
  const db = params.tx || prisma;

  // Verify that the actor is an admin
  const admin = await db.user.findUnique({
    where: { id: params.adminId },
    select: { id: true, role: true },
  });

  if (!admin || (admin.role !== UserRole.SUPER_ADMIN && admin.role !== UserRole.BATCH_ADMIN)) {
    throw new Error('Audit events can only be authored by authorized administrators.');
  }

  const isSensitive = SENSITIVE_ACTIONS.some(action => params.action.toUpperCase().includes(action));

  const event = await db.auditEvent.create({
    data: {
      adminId: params.adminId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      oldValues: params.oldValues !== undefined && params.oldValues !== null ? params.oldValues : Prisma.JsonNull,
      newValues: params.newValues !== undefined && params.newValues !== null ? params.newValues : Prisma.JsonNull,
      ipAddress: params.ipAddress || null,
      userAgent: params.userAgent || null,
    },
  });

  if (isSensitive) {
    // Flag or dispatch alert for Super Admins without logging raw personal email addresses
    console.warn(
      `[AUDIT-ALERT] Sensitive admin action detected: ${params.action} on ${params.entityType}:${params.entityId} by adminId=${admin.id} role=${admin.role}`
    );
  }

  return event;
}

/**
 * Retrieves audit logs. Enforces that ONLY Super Admins may read logs!
 */
export async function getAuditLogs(requestingUserRole: UserRole, limit: number = 50, offset: number = 0) {
  if (requestingUserRole !== UserRole.SUPER_ADMIN) {
    throw new Error('Forbidden: Audit logs are strictly restricted to Super Administrators.');
  }

  return prisma.auditEvent.findMany({
    take: limit,
    skip: offset,
    orderBy: { createdAt: 'desc' },
    include: {
      admin: {
        select: { id: true, name: true, email: true, role: true },
      },
    },
  });
}
