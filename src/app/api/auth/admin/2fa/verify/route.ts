import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import jwt from 'jsonwebtoken';
import { UserRole, TwoFactorMethod } from '@/lib/types';
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupRecoveryCodes,
  isEmailOtpDeliveryAvailable,
  isEncryptedTotpSecret,
  TwoFactorCryptoError,
  verifyAndConsumeRecoveryCode,
  verifyEmailOtp,
  verifyTotp,
} from '@/lib/auth/twoFactor';
import { signSessionToken, createSessionCookie, getJwtSecret } from '@/lib/auth/session';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { resolveClientIp } from '@/lib/auth/clientIp';
import {
  getSecurityStore,
  hashRateLimitIdentifier,
  isChallengeJtiRevoked,
  NO_STORE_HEADERS,
  RateLimitServiceUnavailableError,
  rateLimitExceededResponse,
  rateLimitServiceUnavailableResponse,
  readJsonBodyWithLimit,
  reportAuthSecurityEvent,
  revokeChallengeJti,
} from '@/lib/auth/rateLimit';

const TWO_FA_WINDOW_SECONDS = 15 * 60;
const TWO_FA_IP_MAX_REQUESTS = 25;
const TWO_FA_JTI_MAX_FAILURES = 5;
const TWO_FA_ACCOUNT_MAX_FAILURES = 10;

function getTemp2faSecret(): string {
  return `${getJwtSecret()}_2fa_temp`;
}

export async function POST(req: NextRequest) {
  try {
    const clientIp = resolveClientIp(req);
    const store = getSecurityStore();

    // 1. IP rate limit (25 requests / 15m)
    const ipLimit = await store.limitSlidingWindow(
      'admin-2fa-ip',
      clientIp.bucketId,
      TWO_FA_IP_MAX_REQUESTS,
      TWO_FA_WINDOW_SECONDS
    );
    if (!ipLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/auth/admin/2fa/verify',
        dedupKey: `2fa-ip:${clientIp.bucketId}`,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'ip', limit: TWO_FA_IP_MAX_REQUESTS },
        store,
      });
      return rateLimitExceededResponse({
        limit: ipLimit.limit,
        remaining: ipLimit.remaining,
        resetMs: ipLimit.resetMs,
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    // 2. Body size limit before JWT/crypto checks
    const bodyRes = await readJsonBodyWithLimit(req, 4096);
    if (!bodyRes.ok) return bodyRes.response;

    const { token, code, isRecoveryCode } = bodyRes.data || {};
    if (typeof token !== 'string' || !token || typeof code !== 'string' || !code.trim()) {
      return NextResponse.json(
        { error: 'Token and verification code are required.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    let decoded: any;
    try {
      decoded = jwt.verify(token, getTemp2faSecret());
    } catch {
      return NextResponse.json(
        { error: 'Verification token has expired or is invalid. Please log in again.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const { jti, userId, stage, pendingSecret } = decoded || {};
    if (
      typeof jti !== 'string' ||
      !jti ||
      !userId ||
      typeof userId !== 'string' ||
      (stage !== '2FA_SETUP' && stage !== '2FA_CHALLENGE')
    ) {
      return NextResponse.json(
        { error: 'Invalid verification session.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    // 3. Enforce single-use / revoked challenge JTI and attempt caps
    if (await isChallengeJtiRevoked(jti, store)) {
      return NextResponse.json(
        { error: 'Verification token has expired or been invalidated. Please log in again.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const jtiFailKey = hashRateLimitIdentifier('2fa-jti-fail', jti);
    const acctFailKey = hashRateLimitIdentifier('2fa-acct-fail', userId);
    const [jtiState, acctState] = await Promise.all([
      store.getFailureCounter(jtiFailKey, TWO_FA_JTI_MAX_FAILURES),
      store.getFailureCounter(acctFailKey, TWO_FA_ACCOUNT_MAX_FAILURES),
    ]);

    if (jtiState.blocked) {
      await revokeChallengeJti(jti, TWO_FA_WINDOW_SECONDS, store);
      return rateLimitExceededResponse({
        limit: TWO_FA_JTI_MAX_FAILURES,
        remaining: 0,
        retryAfterSeconds: jtiState.retryAfterSeconds,
        message: 'Too many failed verification attempts. Please sign in again.',
      });
    }

    if (acctState.blocked) {
      return rateLimitExceededResponse({
        limit: TWO_FA_ACCOUNT_MAX_FAILURES,
        remaining: 0,
        retryAfterSeconds: acctState.retryAfterSeconds,
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { adminProfile: true },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Admin user not found.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (!user.isActive || user.deletedAt !== null) {
      return NextResponse.json(
        { error: 'Account is inactive or has been deactivated. Contact Super Administrator.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (user.role !== UserRole.SUPER_ADMIN && user.role !== UserRole.BATCH_ADMIN) {
      return NextResponse.json(
        { error: 'Account is not authorized for administrative access.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (decoded.role && decoded.role !== user.role) {
      return NextResponse.json(
        { error: 'Account role changed since sign-in. Please log in again.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (user.mustChangePassword) {
      return NextResponse.json(
        { error: 'A mandatory password reset is pending. Complete your password reset before signing in.' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    if (typeof decoded.tokenVersion !== 'number' || decoded.tokenVersion !== user.tokenVersion) {
      return NextResponse.json(
        { error: 'Authentication session was invalidated. Please sign in again.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    let isVerified = false;
    let recoveryCodesToDisplay: string[] | null = null;

    if (stage === '2FA_SETUP') {
      if (user.twoFactorEnabled) {
        return NextResponse.json(
          { error: 'Two-factor authentication is already enabled on this account.' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      if (!pendingSecret || typeof pendingSecret !== 'string') {
        return NextResponse.json(
          { error: 'Invalid setup session.' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      let plaintextPendingSecret: string;
      let encryptedSecretToStore: string;
      try {
        if (isEncryptedTotpSecret(pendingSecret)) {
          plaintextPendingSecret = decryptTotpSecret(pendingSecret);
          encryptedSecretToStore = pendingSecret;
        } else {
          plaintextPendingSecret = pendingSecret;
          encryptedSecretToStore = encryptTotpSecret(pendingSecret);
        }
      } catch (err) {
        if (err instanceof TwoFactorCryptoError) {
          return NextResponse.json(
            { error: 'Unable to process two-factor configuration safely.' },
            { status: 500, headers: NO_STORE_HEADERS }
          );
        }
        throw err;
      }

      isVerified = verifyTotp(code, plaintextPendingSecret);
      if (isVerified) {
        const { plaintextCodes, hashedCodes } = await generateBackupRecoveryCodes(8);
        recoveryCodesToDisplay = plaintextCodes;

        const setupClaim = await prisma.user.updateMany({
          where: {
            id: user.id,
            twoFactorEnabled: false,
          },
          data: {
            twoFactorEnabled: true,
            twoFactorSecret: encryptedSecretToStore,
            twoFactorMethod: TwoFactorMethod.AUTHENTICATOR_APP,
            recoveryCodes: hashedCodes,
          },
        });

        if (setupClaim.count !== 1) {
          return NextResponse.json(
            { error: 'Two-factor authentication is already enabled on this account.' },
            { status: 409, headers: NO_STORE_HEADERS }
          );
        }

        await logAuditEvent({
          adminId: user.id,
          action: 'TWO_FACTOR_ENABLED',
          entityType: 'User',
          entityId: user.id,
          newValues: { method: TwoFactorMethod.AUTHENTICATOR_APP },
          ipAddress: clientIp.auditIp,
          userAgent: req.headers?.get?.('user-agent'),
        });
      }
    } else {
      if (isRecoveryCode) {
        isVerified = await verifyAndConsumeRecoveryCode(user.id, code);
        if (isVerified) {
          await logAuditEvent({
            adminId: user.id,
            action: 'TWO_FACTOR_RECOVERY_CODE_USED',
            entityType: 'User',
            entityId: user.id,
            ipAddress: clientIp.auditIp,
            userAgent: req.headers?.get?.('user-agent'),
          });
        }
      } else if (user.twoFactorMethod === TwoFactorMethod.EMAIL_OTP) {
        if (!isEmailOtpDeliveryAvailable()) {
          return NextResponse.json(
            {
              error:
                'Email-based two-factor verification is temporarily unavailable. Use a backup recovery code or contact Super Administrator.',
              emailOtpUnavailable: true,
              code: 'EMAIL_OTP_UNAVAILABLE',
            },
            { status: 503, headers: NO_STORE_HEADERS }
          );
        }
        isVerified = await verifyEmailOtp(user.email, code);
      } else {
        if (!user.twoFactorSecret) {
          return NextResponse.json(
            { error: '2FA configuration missing on account.' },
            { status: 401, headers: NO_STORE_HEADERS }
          );
        }
        try {
          const decryptedSecret = decryptTotpSecret(user.twoFactorSecret);
          isVerified = verifyTotp(code, decryptedSecret);
        } catch {
          return NextResponse.json(
            { error: '2FA secret could not be verified. Contact Super Administrator.' },
            { status: 401, headers: NO_STORE_HEADERS }
          );
        }
      }
    }

    if (!isVerified) {
      const [jtiFail, acctFail] = await Promise.all([
        store.incrementFailureCounter(jtiFailKey, TWO_FA_WINDOW_SECONDS),
        store.incrementFailureCounter(acctFailKey, TWO_FA_WINDOW_SECONDS),
      ]);

      if (jtiFail.count >= TWO_FA_JTI_MAX_FAILURES) {
        await revokeChallengeJti(jti, TWO_FA_WINDOW_SECONDS, store);
        await reportAuthSecurityEvent({
          action: 'TWO_FACTOR_CHALLENGE_REVOKED',
          endpoint: '/api/auth/admin/2fa/verify',
          dedupKey: `2fa-jti-revoked:${jti}`,
          adminId: user.id,
          entityType: 'User',
          entityId: user.id,
          auditIp: clientIp.auditIp,
          userAgent: req.headers?.get?.('user-agent'),
          metadata: { failures: jtiFail.count, stage },
          store,
        });
        return rateLimitExceededResponse({
          limit: TWO_FA_JTI_MAX_FAILURES,
          remaining: 0,
          retryAfterSeconds: jtiFail.retryAfterSeconds,
          message:
            'Too many failed 2FA verification attempts. Verification session invalidated; please sign in again.',
        });
      }

      if (acctFail.count >= TWO_FA_ACCOUNT_MAX_FAILURES) {
        await reportAuthSecurityEvent({
          action: 'AUTH_RATE_LIMIT_TRIGGERED',
          endpoint: '/api/auth/admin/2fa/verify',
          dedupKey: `2fa-acct:${user.id}`,
          adminId: user.id,
          entityType: 'User',
          entityId: user.id,
          auditIp: clientIp.auditIp,
          userAgent: req.headers?.get?.('user-agent'),
          metadata: { scope: 'account-2fa', failures: acctFail.count },
          store,
        });
        return rateLimitExceededResponse({
          limit: TWO_FA_ACCOUNT_MAX_FAILURES,
          remaining: 0,
          retryAfterSeconds: acctFail.retryAfterSeconds,
        });
      }

      return NextResponse.json(
        { error: 'Invalid verification or recovery code.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    // Verified cleanly: revoke temporary challenge JTI (prevent replay) and clear account failure counter
    await Promise.all([
      revokeChallengeJti(jti, TWO_FA_WINDOW_SECONDS, store),
      store.delKey(acctFailKey),
    ]);

    const sessionToken = signSessionToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      avatarUrl: user.avatarUrl,
      twoFactorVerified: true,
      tokenVersion: user.tokenVersion,
    });

    const cookieData = createSessionCookie(sessionToken);

    const response = NextResponse.json(
      {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          inactivityTimeoutMins: user.adminProfile?.inactivityTimeoutMins || 30,
        },
        backupRecoveryCodes: recoveryCodesToDisplay,
        message: 'Two-Factor Authentication successful.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );

    response.cookies.set(cookieData.name, cookieData.value, cookieData.options);
    return response;
  } catch (err) {
    if (err instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    console.error('2FA Verify Error');
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
