import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import {
  ADMIN_PASSWORD_RESET_TOKEN_TTL_MINS,
  generateOneTimeResetToken,
  NO_STORE_HEADERS,
} from '@/lib/auth/adminPasswordReset';
import { resolveClientIp } from '@/lib/auth/clientIp';
import { verifyAdminStepUpTotp } from '@/lib/auth/stepUpTotp';
import {
  getSecurityStore,
  hashRateLimitIdentifier,
  RateLimitServiceUnavailableError,
  rateLimitExceededResponse,
  rateLimitServiceUnavailableResponse,
  readJsonBodyWithLimit,
  reportAuthSecurityEvent,
} from '@/lib/auth/rateLimit';

const RESET_ISSUANCE_WINDOW_SECONDS = 15 * 60;
const RESET_ISSUANCE_IP_MAX = 20;
const RESET_ISSUANCE_ACTOR_MAX = 10;
const RESET_ISSUANCE_TARGET_WINDOW_SECONDS = 30 * 60;
const RESET_ISSUANCE_TARGET_MAX = 3;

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

  // Self-reset is strictly forbidden through administrative reset endpoints
  if (targetId === auth.user.id) {
    return NextResponse.json(
      { error: 'Self-reset is forbidden. Use self-service password change tools instead.' },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const clientIp = resolveClientIp(req);
    const store = getSecurityStore();

    // 1. IP and Actor request limits
    const [ipLimit, actorLimit] = await Promise.all([
      store.limitSlidingWindow(
        'super-reset-pwd-ip',
        clientIp.bucketId,
        RESET_ISSUANCE_IP_MAX,
        RESET_ISSUANCE_WINDOW_SECONDS
      ),
      store.limitSlidingWindow(
        'super-reset-pwd-actor',
        hashRateLimitIdentifier('actor', auth.user.id),
        RESET_ISSUANCE_ACTOR_MAX,
        RESET_ISSUANCE_WINDOW_SECONDS
      ),
    ]);

    if (!ipLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/admin/super/admins/[id]/reset-password',
        dedupKey: `reset-pwd-ip:${clientIp.bucketId}`,
        adminId: auth.user.id,
        entityType: 'User',
        entityId: auth.user.id,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'ip', limit: RESET_ISSUANCE_IP_MAX },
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
        endpoint: '/api/admin/super/admins/[id]/reset-password',
        dedupKey: `reset-pwd-actor:${auth.user.id}`,
        adminId: auth.user.id,
        entityType: 'User',
        entityId: auth.user.id,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'actor', limit: RESET_ISSUANCE_ACTOR_MAX },
        store,
      });
      return rateLimitExceededResponse({
        limit: actorLimit.limit,
        remaining: actorLimit.remaining,
        resetMs: actorLimit.resetMs,
        retryAfterSeconds: actorLimit.retryAfterSeconds,
      });
    }

    // 2. Bounded payload & Super Admin step-up TOTP verification (5 failed attempts / 15m)
    const bodyRes = await readJsonBodyWithLimit(req, 4096);
    if (!bodyRes.ok) return bodyRes.response;

    const stepUp = await verifyAdminStepUpTotp({
      actorId: auth.user.id,
      totpCode: bodyRes.data?.totpCode,
      endpoint: '/api/admin/super/admins/[id]/reset-password',
      clientIp,
      userAgent: req.headers?.get?.('user-agent'),
      requireSuperAdmin: true,
      store,
    });
    if (!stepUp.ok) return stepUp.response;

    // 3. Validate target eligibility before consuming target quota (never let unauthorized/ineligible calls lock target)
    const preTarget = await prisma.user.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        role: true,
        isActive: true,
        deletedAt: true,
        adminProfile: { select: { id: true } },
      },
    });

    if (!preTarget) {
      return NextResponse.json(
        { error: 'Target administrator not found.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }
    if (preTarget.deletedAt !== null) {
      return NextResponse.json(
        { error: 'Cannot reset password for a soft-deleted account.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (!preTarget.isActive) {
      return NextResponse.json(
        { error: 'Cannot reset password for an inactive account.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (preTarget.role === UserRole.SUPER_ADMIN) {
      return NextResponse.json(
        { error: 'Super Administrator accounts cannot be reset through this endpoint.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (preTarget.role !== UserRole.BATCH_ADMIN) {
      return NextResponse.json(
        { error: 'Target user is not an eligible Batch Administrator.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (!preTarget.adminProfile) {
      return NextResponse.json(
        { error: 'Target Batch Administrator credential profile is missing.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // 4. Target issuance limit (3 issued tokens / 30m) — checked before any DB session invalidation
    const targetLimit = await store.limitSlidingWindow(
      'super-reset-pwd-target',
      hashRateLimitIdentifier('target', targetId),
      RESET_ISSUANCE_TARGET_MAX,
      RESET_ISSUANCE_TARGET_WINDOW_SECONDS
    );
    if (!targetLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/admin/super/admins/[id]/reset-password',
        dedupKey: `reset-pwd-target:${targetId}`,
        adminId: auth.user.id,
        entityType: 'User',
        entityId: targetId,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'target', limit: RESET_ISSUANCE_TARGET_MAX },
        store,
      });
      return rateLimitExceededResponse({
        limit: targetLimit.limit,
        remaining: targetLimit.remaining,
        resetMs: targetLimit.resetMs,
        retryAfterSeconds: targetLimit.retryAfterSeconds,
        message: 'Too many password reset tokens issued for this administrator. Please wait before retrying.',
      });
    }

    const issueResult = await prisma.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({
        where: { id: auth.user.id },
        select: {
          id: true,
          role: true,
          isActive: true,
          deletedAt: true,
          mustChangePassword: true,
        },
      });

      if (
        !actor ||
        !actor.isActive ||
        actor.deletedAt !== null ||
        actor.role !== UserRole.SUPER_ADMIN ||
        actor.mustChangePassword
      ) {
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
          adminProfile: { select: { id: true } },
        },
      });

      if (!target) {
        return { error: 'Target administrator not found.', status: 404 as const };
      }
      if (target.deletedAt !== null) {
        return { error: 'Cannot reset password for a soft-deleted account.', status: 403 as const };
      }
      if (!target.isActive) {
        return { error: 'Cannot reset password for an inactive account.', status: 403 as const };
      }
      if (target.role !== UserRole.BATCH_ADMIN) {
        return { error: 'Target user is not an eligible Batch Administrator.', status: 403 as const };
      }
      if (!target.adminProfile) {
        return { error: 'Target Batch Administrator credential profile is missing.', status: 400 as const };
      }

      const now = new Date();
      const expiresAt = new Date(
        now.getTime() + ADMIN_PASSWORD_RESET_TOKEN_TTL_MINS * 60 * 1000
      );

      const invalidated = await tx.adminPasswordResetToken.updateMany({
        where: {
          userId: target.id,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          expiresAt: new Date(now.getTime() - 1000),
        },
      });

      const { rawToken, tokenHash } = generateOneTimeResetToken();

      await tx.adminPasswordResetToken.create({
        data: {
          userId: target.id,
          tokenHash,
          issuedById: actor.id,
          expiresAt,
        },
      });

      await tx.user.update({
        where: { id: target.id },
        data: {
          mustChangePassword: true,
          tokenVersion: { increment: 1 },
        },
      });

      await logAuditEvent({
        adminId: actor.id,
        action: 'ADMIN_PASSWORD_RESET_ISSUED_BY_SUPER_ADMIN',
        entityType: 'User',
        entityId: target.id,
        newValues: {
          targetAdminId: target.id,
          targetRole: target.role,
          expiresAt: expiresAt.toISOString(),
          expiresInMinutes: ADMIN_PASSWORD_RESET_TOKEN_TTL_MINS,
          invalidatedPreviousTokensCount: invalidated.count,
          mustChangePassword: true,
          sessionsInvalidated: true,
          deliveryMode: 'ONE_TIME_OPERATOR_HANDOFF',
        },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        tx,
      });

      return {
        status: 200 as const,
        rawToken,
        expiresAt: expiresAt.toISOString(),
        target: {
          id: target.id,
          email: target.email,
          name: target.name,
          role: target.role,
        },
      };
    });

    if ('error' in issueResult) {
      return NextResponse.json(
        { error: issueResult.error },
        { status: issueResult.status, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        success: true,
        deliveryMode: 'ONE_TIME_OPERATOR_HANDOFF',
        resetToken: issueResult.rawToken,
        expiresAt: issueResult.expiresAt,
        expiresInMinutes: ADMIN_PASSWORD_RESET_TOKEN_TTL_MINS,
        target: issueResult.target,
        message:
          'One-time password reset token issued. Existing sessions for this Batch Administrator have been invalidated. Deliver this token securely; it is shown only once.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    console.error('Super Admin Password Reset Issuance Error');
    return NextResponse.json(
      { error: 'Failed to issue Batch Administrator password reset token.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
