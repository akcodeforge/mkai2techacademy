import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { generateBackupRecoveryCodes } from '@/lib/auth/twoFactor';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';
import { verifyAdminStepUpTotp } from '@/lib/auth/stepUpTotp';
import {
  getSecurityStore,
  NO_STORE_HEADERS,
  RateLimitServiceUnavailableError,
  rateLimitExceededResponse,
  rateLimitServiceUnavailableResponse,
  readJsonBodyWithLimit,
  reportAuthSecurityEvent,
} from '@/lib/auth/rateLimit';

const REGEN_WINDOW_SECONDS = 15 * 60;
const REGEN_IP_MAX_REQUESTS = 15;

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.SUPER_ADMIN, UserRole.BATCH_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const clientIp = resolveClientIp(req);
    const store = getSecurityStore();

    // 1. IP sliding-window limit (15 requests / 15m)
    const ipLimit = await store.limitSlidingWindow(
      'admin-recovery-regen-ip',
      clientIp.bucketId,
      REGEN_IP_MAX_REQUESTS,
      REGEN_WINDOW_SECONDS
    );
    if (!ipLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/admin/account/recovery-codes/regenerate',
        dedupKey: `regen-ip:${clientIp.bucketId}`,
        adminId: auth.user.id,
        entityType: 'User',
        entityId: auth.user.id,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'ip', limit: REGEN_IP_MAX_REQUESTS },
        store,
      });
      return rateLimitExceededResponse({
        limit: ipLimit.limit,
        remaining: ipLimit.remaining,
        resetMs: ipLimit.resetMs,
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    // 2. Body size limit + step-up TOTP verification (5 failed attempts / 15m)
    const bodyRes = await readJsonBodyWithLimit(req, 4096);
    if (!bodyRes.ok) return bodyRes.response;

    const stepUp = await verifyAdminStepUpTotp({
      actorId: auth.user.id,
      totpCode: bodyRes.data?.totpCode,
      endpoint: '/api/admin/account/recovery-codes/regenerate',
      clientIp,
      userAgent: req.headers?.get?.('user-agent'),
      requireSuperAdmin: false,
      store,
    });
    if (!stepUp.ok) return stepUp.response;

    const user = await prisma.user.findUnique({
      where: { id: auth.user.id },
      select: {
        id: true,
        role: true,
        isActive: true,
        deletedAt: true,
        twoFactorEnabled: true,
        twoFactorSecret: true,
        recoveryCodes: true,
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Administrator account not found.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (!user.isActive || user.deletedAt !== null) {
      return NextResponse.json(
        { error: 'Account is inactive or has been deactivated.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.BATCH_ADMIN) {
      return NextResponse.json(
        { error: 'Account is not authorized for administrative access.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (!user.twoFactorEnabled || !user.twoFactorSecret) {
      return NextResponse.json(
        { error: 'Authenticator 2FA must be configured before regenerating recovery codes.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { plaintextCodes, hashedCodes } = await generateBackupRecoveryCodes(8);

    await prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: {
          id: user.id,
          isActive: true,
          deletedAt: null,
          twoFactorEnabled: true,
          twoFactorSecret: user.twoFactorSecret,
          recoveryCodes: { equals: user.recoveryCodes },
        },
        data: {
          recoveryCodes: hashedCodes,
        },
      });

      if (updated.count !== 1) {
        throw new Error('RECOVERY_REGEN_CONFLICT');
      }

      await logAuditEvent({
        adminId: user.id,
        action: 'ADMIN_RECOVERY_CODES_REGENERATED',
        entityType: 'User',
        entityId: user.id,
        newValues: {
          codesGeneratedCount: hashedCodes.length,
          previousCodesInvalidated: true,
        },
        ipAddress: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        tx,
      });
    });

    return NextResponse.json(
      {
        success: true,
        recoveryCodes: plaintextCodes,
        message:
          'New backup recovery codes generated. All prior recovery codes have been invalidated. Store these securely offline; they are shown only once.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error: any) {
    if (error instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    if (error?.message === 'RECOVERY_REGEN_CONFLICT') {
      return NextResponse.json(
        { error: 'Recovery-code regeneration conflicted with a concurrent update. Please try again.' },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }
    console.error('Admin Recovery Code Regeneration Error');
    return NextResponse.json(
      { error: 'Failed to regenerate backup recovery codes.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
