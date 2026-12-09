import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { TwoFactorMethod, UserRole } from '@/lib/types';
import { decryptTotpSecret, TwoFactorCryptoError, verifyTotp } from '@/lib/auth/twoFactor';
import { ClientIpResolution } from '@/lib/auth/clientIp';
import {
  DistributedSecurityStore,
  hashRateLimitIdentifier,
  NO_STORE_HEADERS,
  rateLimitExceededResponse,
  reportAuthSecurityEvent,
} from '@/lib/auth/rateLimit';

const STEP_UP_WINDOW_SECONDS = 15 * 60;
const STEP_UP_MAX_FAILURES = 5;

export async function verifyAdminStepUpTotp(params: {
  actorId: string;
  totpCode: unknown;
  endpoint: string;
  clientIp: ClientIpResolution;
  userAgent?: string | null;
  requireSuperAdmin?: boolean;
  store: DistributedSecurityStore;
}): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const cleanCode = typeof params.totpCode === 'string' ? params.totpCode.trim() : '';
  if (!/^\d{6}$/.test(cleanCode)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            'A valid 6-digit authenticator verification code is required for step-up authorization.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const stepUpKey = hashRateLimitIdentifier('admin-stepup-fail', params.actorId);
  const failState = await params.store.getFailureCounter(stepUpKey, STEP_UP_MAX_FAILURES);
  if (failState.blocked) {
    return {
      ok: false,
      response: rateLimitExceededResponse({
        limit: STEP_UP_MAX_FAILURES,
        remaining: 0,
        retryAfterSeconds: failState.retryAfterSeconds,
        message: 'Too many failed step-up verification attempts. Please try again later.',
      }),
    };
  }

  const actor = await prisma.user.findUnique({
    where: { id: params.actorId },
    select: {
      id: true,
      role: true,
      isActive: true,
      deletedAt: true,
      mustChangePassword: true,
      twoFactorEnabled: true,
      twoFactorMethod: true,
      twoFactorSecret: true,
    },
  });

  if (
    !actor ||
    !actor.isActive ||
    actor.deletedAt !== null ||
    actor.mustChangePassword ||
    (params.requireSuperAdmin
      ? actor.role !== UserRole.SUPER_ADMIN
      : actor.role !== UserRole.SUPER_ADMIN && actor.role !== UserRole.BATCH_ADMIN)
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Actor authorization could not be verified.' },
        { status: 403, headers: NO_STORE_HEADERS }
      ),
    };
  }

  if (
    !actor.twoFactorEnabled ||
    actor.twoFactorMethod === TwoFactorMethod.EMAIL_OTP ||
    !actor.twoFactorSecret
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Authenticator 2FA must be configured before performing this operation.' },
        { status: 400, headers: NO_STORE_HEADERS }
      ),
    };
  }

  let decryptedSecret: string;
  try {
    decryptedSecret = decryptTotpSecret(actor.twoFactorSecret);
  } catch (err) {
    if (err instanceof TwoFactorCryptoError) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: '2FA credentials could not be verified. Contact Super Administrator.' },
          { status: 401, headers: NO_STORE_HEADERS }
        ),
      };
    }
    throw err;
  }

  if (!verifyTotp(cleanCode, decryptedSecret)) {
    const fail = await params.store.incrementFailureCounter(stepUpKey, STEP_UP_WINDOW_SECONDS);
    if (fail.count >= STEP_UP_MAX_FAILURES) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: params.endpoint,
        dedupKey: `stepup:${params.actorId}`,
        adminId: params.actorId,
        entityType: 'User',
        entityId: params.actorId,
        auditIp: params.clientIp.auditIp,
        userAgent: params.userAgent,
        metadata: { scope: 'step-up-totp', failures: fail.count },
        store: params.store,
      });
      return {
        ok: false,
        response: rateLimitExceededResponse({
          limit: STEP_UP_MAX_FAILURES,
          remaining: 0,
          retryAfterSeconds: fail.retryAfterSeconds,
          message: 'Too many failed step-up verification attempts. Please try again later.',
        }),
      };
    }

    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid authenticator verification code.' },
        { status: 401, headers: NO_STORE_HEADERS }
      ),
    };
  }

  await params.store.delKey(stepUpKey);
  return { ok: true };
}
