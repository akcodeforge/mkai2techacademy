import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';
import { verifyAdminStepUpTotp } from '@/lib/auth/stepUpTotp';
import {
  getSecurityStore,
  hashRateLimitIdentifier,
  NO_STORE_HEADERS,
  RateLimitServiceUnavailableError,
  rateLimitExceededResponse,
  rateLimitServiceUnavailableResponse,
  readJsonBodyWithLimit,
  reportAuthSecurityEvent,
} from '@/lib/auth/rateLimit';

const RESET_AUTH_WINDOW_SECONDS = 15 * 60;
const RESET_AUTH_IP_MAX = 20;
const RESET_AUTH_ACTOR_MAX = 10;
const RESET_AUTH_TARGET_WINDOW_SECONDS = 30 * 60;
const RESET_AUTH_TARGET_MAX = 3;

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  const targetId = typeof params?.id === 'string' ? params.id.trim() : '';
  if (!targetId) {
    return NextResponse.json(
      { error: 'Target administrator ID is required.' },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // Self-lockout protection: Super Admin cannot reset their own authentication via this endpoint
  if (targetId === auth.user.id) {
    return NextResponse.json(
      {
        error:
          'Self-reset is forbidden. Another active Super Administrator or self-service tools must be used.',
      },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const clientIp = resolveClientIp(req);
    const store = getSecurityStore();

    // 1. IP and Actor request limits
    const [ipLimit, actorLimit] = await Promise.all([
      store.limitSlidingWindow(
        'super-reset-auth-ip',
        clientIp.bucketId,
        RESET_AUTH_IP_MAX,
        RESET_AUTH_WINDOW_SECONDS
      ),
      store.limitSlidingWindow(
        'super-reset-auth-actor',
        hashRateLimitIdentifier('actor', auth.user.id),
        RESET_AUTH_ACTOR_MAX,
        RESET_AUTH_WINDOW_SECONDS
      ),
    ]);

    if (!ipLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/admin/super/admins/[id]/reset-auth',
        dedupKey: `reset-auth-ip:${clientIp.bucketId}`,
        adminId: auth.user.id,
        entityType: 'User',
        entityId: auth.user.id,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'ip', limit: RESET_AUTH_IP_MAX },
        store,
      });
      return rateLimitExceededResponse({
        limit: ipLimit.limit,
        remaining: ipLimit.remaining,
        resetMs: ipLimit.resetMs,
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    if (!actorLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/admin/super/admins/[id]/reset-auth',
        dedupKey: `reset-auth-actor:${auth.user.id}`,
        adminId: auth.user.id,
        entityType: 'User',
        entityId: auth.user.id,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'actor', limit: RESET_AUTH_ACTOR_MAX },
        store,
      });
      return rateLimitExceededResponse({
        limit: actorLimit.limit,
        remaining: actorLimit.remaining,
        resetMs: actorLimit.resetMs,
        retryAfterSeconds: actorLimit.retryAfterSeconds,
      });
    }

    // 2. Bounded payload & mandatory Super Admin step-up TOTP verification (5 failed attempts / 15m)
    const bodyRes = await readJsonBodyWithLimit(req, 4096);
    if (!bodyRes.ok) return bodyRes.response;

    const stepUp = await verifyAdminStepUpTotp({
      actorId: auth.user.id,
      totpCode: bodyRes.data?.totpCode,
      endpoint: '/api/admin/super/admins/[id]/reset-auth',
      clientIp,
      userAgent: req.headers?.get?.('user-agent'),
      requireSuperAdmin: true,
      store,
    });
    if (!stepUp.ok) return stepUp.response;

    // 3. Pre-validate target eligibility before checking target limit
    const preTarget = await prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, role: true, isActive: true, deletedAt: true },
    });

    if (!preTarget) {
      return NextResponse.json(
        { error: 'Target administrator not found.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }
    if (preTarget.deletedAt !== null) {
      return NextResponse.json(
        { error: 'Cannot reset authentication for a soft-deleted account.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (!preTarget.isActive) {
      return NextResponse.json(
        { error: 'Cannot reset authentication for an inactive account.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (preTarget.role !== UserRole.SUPER_ADMIN && preTarget.role !== UserRole.BATCH_ADMIN) {
      return NextResponse.json(
        { error: 'Target user is not an administrator.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    // 4. Target 2FA-reset limit (3 resets / 30m)
    const targetLimit = await store.limitSlidingWindow(
      'super-reset-auth-target',
      hashRateLimitIdentifier('target', targetId),
      RESET_AUTH_TARGET_MAX,
      RESET_AUTH_TARGET_WINDOW_SECONDS
    );
    if (!targetLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/admin/super/admins/[id]/reset-auth',
        dedupKey: `reset-auth-target:${targetId}`,
        adminId: auth.user.id,
        entityType: 'User',
        entityId: targetId,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'target', limit: RESET_AUTH_TARGET_MAX },
        store,
      });
      return rateLimitExceededResponse({
        limit: targetLimit.limit,
        remaining: targetLimit.remaining,
        resetMs: targetLimit.resetMs,
        retryAfterSeconds: targetLimit.retryAfterSeconds,
      });
    }

    const resetResult = await prisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: auth.user.id },
        select: { id: true, role: true, isActive: true, deletedAt: true },
      });

      if (!actor || !actor.isActive || actor.deletedAt !== null || actor.role !== UserRole.SUPER_ADMIN) {
        return { error: 'Actor authorization could not be verified.', status: 403 as const };
      }

      const target = await tx.user.findUnique({
        where: { id: targetId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          deletedAt: true,
          twoFactorEnabled: true,
          recoveryCodes: true,
        },
      });

      if (!target) {
        return { error: 'Target administrator not found.', status: 404 as const };
      }
      if (target.deletedAt !== null) {
        return { error: 'Cannot reset authentication for a soft-deleted account.', status: 403 as const };
      }
      if (!target.isActive) {
        return { error: 'Cannot reset authentication for an inactive account.', status: 403 as const };
      }
      if (target.role !== UserRole.SUPER_ADMIN && target.role !== UserRole.BATCH_ADMIN) {
        return { error: 'Target user is not an administrator.', status: 403 as const };
      }

      if (target.role === UserRole.SUPER_ADMIN) {
        const otherActiveSuperAdmins = await tx.user.count({
          where: {
            id: { not: target.id },
            role: UserRole.SUPER_ADMIN,
            isActive: true,
            deletedAt: null,
          },
        });

        if (otherActiveSuperAdmins < 1) {
          return {
            error: 'Operation blocked: Cannot reset authentication on the last active Super Administrator.',
            status: 409 as const,
          };
        }
      }

      await tx.user.update({
        where: { id: target.id },
        data: {
          twoFactorEnabled: false,
          twoFactorSecret: null,
          recoveryCodes: [],
          tokenVersion: { increment: 1 },
        },
      });

      await logAuditEvent({
        adminId: actor.id,
        action: 'ADMIN_AUTH_RESET_BY_SUPER_ADMIN',
        entityType: 'User',
        entityId: target.id,
        oldValues: {
          twoFactorEnabled: target.twoFactorEnabled,
          hadRecoveryCodes: Array.isArray(target.recoveryCodes) && target.recoveryCodes.length > 0,
        },
        newValues: {
          targetAdminId: target.id,
          targetRole: target.role,
          twoFactorEnabled: false,
          twoFactorSecretCleared: true,
          recoveryCodesInvalidated: true,
          sessionsInvalidated: true,
        },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        tx,
      });

      return {
        status: 200 as const,
        target: {
          id: target.id,
          email: target.email,
          name: target.name,
          role: target.role,
          twoFactorEnabled: false,
        },
      };
    });

    if ('error' in resetResult) {
      return NextResponse.json(
        { error: resetResult.error },
        { status: resetResult.status, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        message:
          'Target administrator 2FA secret and backup recovery codes have been cleared. Fresh 2FA enrollment will be required on next login.',
        target: resetResult.target,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    console.error('Super Admin Reset Auth Error');
    return NextResponse.json(
      { error: 'Failed to reset target administrator authentication.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
