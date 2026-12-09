import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '@/lib/prisma';
import { UserRole, TwoFactorMethod } from '@/lib/types';
import {
  clearEmailOtp,
  dispatchAdminEmailOtp,
  encryptTotpSecret,
  generateEmailOtp,
  generateTotpSetup,
  isEmailOtpDeliveryAvailable,
} from '@/lib/auth/twoFactor';
import { getJwtSecret } from '@/lib/auth/session';
import { resolveClientIp } from '@/lib/auth/clientIp';
import {
  checkProgressiveAccountCooldown,
  clearProgressiveAccountFailures,
  getSecurityStore,
  hashRateLimitIdentifier,
  NO_STORE_HEADERS,
  RateLimitServiceUnavailableError,
  rateLimitExceededResponse,
  rateLimitServiceUnavailableResponse,
  readJsonBodyWithLimit,
  recordProgressiveAccountFailure,
  reportAuthSecurityEvent,
} from '@/lib/auth/rateLimit';

const LOGIN_WINDOW_SECONDS = 15 * 60;
const LOGIN_IP_MAX_REQUESTS = 20;
const LOGIN_IP_EMAIL_MAX_FAILURES = 5;
const LOGIN_ACCOUNT_SOFT_THRESHOLD = 15;
const DUMMY_BCRYPT_HASH = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 12);

function getTemp2faSecret(): string {
  return `${getJwtSecret()}_2fa_temp`;
}

export async function POST(req: NextRequest) {
  try {
    const clientIp = resolveClientIp(req);
    const store = getSecurityStore();

    // 1. IP-based request limit (20 requests / 15m)
    const ipLimit = await store.limitSlidingWindow(
      'admin-login-ip',
      clientIp.bucketId,
      LOGIN_IP_MAX_REQUESTS,
      LOGIN_WINDOW_SECONDS
    );
    if (!ipLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/auth/admin/login',
        dedupKey: `login-ip:${clientIp.bucketId}`,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'ip', limit: LOGIN_IP_MAX_REQUESTS },
        store,
      });
      return rateLimitExceededResponse({
        limit: ipLimit.limit,
        remaining: ipLimit.remaining,
        resetMs: ipLimit.resetMs,
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    // 2. Bounded body parsing before bcrypt work
    const bodyRes = await readJsonBodyWithLimit(req, 8192);
    if (!bodyRes.ok) return bodyRes.response;

    const { email, password } = bodyRes.data || {};
    if (
      typeof email !== 'string' ||
      !email.trim() ||
      typeof password !== 'string' ||
      !password ||
      Buffer.byteLength(password, 'utf8') > 128
    ) {
      return NextResponse.json(
        { error: 'Email and password are required.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const cleanEmail = email.toLowerCase().trim();
    const ipEmailKey = hashRateLimitIdentifier('admin-login-ip-email', `${clientIp.bucketId}:${cleanEmail}`);

    // 3. Check IP+email cooldown (5 failed attempts / 15m) and distributed progressive account cooldown (15 / 15m)
    const [ipEmailState, accountCooldown] = await Promise.all([
      store.getFailureCounter(ipEmailKey, LOGIN_IP_EMAIL_MAX_FAILURES),
      checkProgressiveAccountCooldown('admin-login', cleanEmail, store),
    ]);

    if (ipEmailState.blocked) {
      return rateLimitExceededResponse({
        limit: LOGIN_IP_EMAIL_MAX_FAILURES,
        remaining: 0,
        retryAfterSeconds: ipEmailState.retryAfterSeconds,
      });
    }

    if (accountCooldown.blocked) {
      return rateLimitExceededResponse({
        retryAfterSeconds: accountCooldown.retryAfterSeconds,
      });
    }

    // 4. Lookup account & always execute constant-time-aligned bcrypt comparison
    const user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      include: { adminProfile: true },
    });

    const isEligibleAdmin =
      Boolean(user) &&
      (user!.role === UserRole.SUPER_ADMIN || user!.role === UserRole.BATCH_ADMIN) &&
      user!.isActive &&
      user!.deletedAt === null;

    const storedPasswordHash = user?.adminProfile?.phone;
    const hasValidHash =
      isEligibleAdmin && typeof storedPasswordHash === 'string' && storedPasswordHash.startsWith('$2');

    const isPasswordValid = hasValidHash
      ? await bcrypt.compare(password, storedPasswordHash!)
      : await bcrypt.compare(password, DUMMY_BCRYPT_HASH).then(() => false);

    if (!isEligibleAdmin || !isPasswordValid) {
      const [ipEmailFail, acctFail] = await Promise.all([
        store.incrementFailureCounter(ipEmailKey, LOGIN_WINDOW_SECONDS),
        recordProgressiveAccountFailure(
          'admin-login',
          cleanEmail,
          LOGIN_ACCOUNT_SOFT_THRESHOLD,
          LOGIN_WINDOW_SECONDS,
          store
        ),
      ]);

      const knownAdminId =
        user && (user.role === UserRole.SUPER_ADMIN || user.role === UserRole.BATCH_ADMIN)
          ? user.id
          : null;

      if (ipEmailFail.count >= LOGIN_IP_EMAIL_MAX_FAILURES || acctFail.cooldownTriggered) {
        await reportAuthSecurityEvent({
          action: 'AUTH_RATE_LIMIT_TRIGGERED',
          endpoint: '/api/auth/admin/login',
          dedupKey: `login-fail:${clientIp.bucketId}:${knownAdminId || 'unknown'}`,
          adminId: knownAdminId,
          entityType: knownAdminId ? 'User' : 'SecurityPolicy',
          entityId: knownAdminId || 'admin-login',
          auditIp: clientIp.auditIp,
          userAgent: req.headers?.get?.('user-agent'),
          metadata: {
            scope: acctFail.cooldownTriggered ? 'distributed-account-progressive' : 'ip-email',
            ipEmailCount: ipEmailFail.count,
            accountCount: acctFail.count,
          },
          store,
        });
      }

      if (ipEmailFail.count >= LOGIN_IP_EMAIL_MAX_FAILURES) {
        return rateLimitExceededResponse({
          limit: LOGIN_IP_EMAIL_MAX_FAILURES,
          remaining: 0,
          retryAfterSeconds: ipEmailFail.retryAfterSeconds,
        });
      }

      if (acctFail.cooldownTriggered) {
        return rateLimitExceededResponse({
          retryAfterSeconds: acctFail.cooldownSeconds,
        });
      }

      return NextResponse.json(
        { error: 'Invalid administrator credentials.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    // Password proven valid: clear IP+email & progressive account failure buckets
    await Promise.all([
      store.delKey(ipEmailKey),
      clearProgressiveAccountFailures('admin-login', cleanEmail, store),
    ]);

    if (user!.mustChangePassword) {
      return NextResponse.json(
        {
          error:
            'A mandatory password reset is pending on this administrator account. Complete your password reset using your one-time reset token before signing in.',
          requiresPasswordReset: true,
        },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const challengeJti = crypto.randomUUID();

    // MANDATORY 2FA ENFORCEMENT
    if (!user!.twoFactorEnabled) {
      const totpSetup = await generateTotpSetup(user!.email);
      const encryptedPendingSecret = encryptTotpSecret(totpSetup.secret);

      const setupToken = jwt.sign(
        {
          jti: challengeJti,
          userId: user!.id,
          email: user!.email,
          role: user!.role,
          tokenVersion: user!.tokenVersion,
          stage: '2FA_SETUP',
          pendingSecret: encryptedPendingSecret,
        },
        getTemp2faSecret(),
        { expiresIn: '10m' }
      );

      return NextResponse.json(
        {
          requiresTwoFactorSetup: true,
          setupToken,
          qrCode: totpSetup.qrCodeDataUrl,
          secret: totpSetup.secret,
          message: 'Mandatory 2FA setup required. Scan QR code in Authenticator app to proceed.',
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    if (user!.twoFactorMethod === TwoFactorMethod.EMAIL_OTP) {
      if (!isEmailOtpDeliveryAvailable()) {
        return NextResponse.json(
          {
            error:
              'Email-based two-factor verification is temporarily unavailable because email delivery is not configured. Contact Super Administrator.',
            emailOtpUnavailable: true,
            code: 'EMAIL_OTP_UNAVAILABLE',
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }

      const otp = await generateEmailOtp(user!.email);
      const delivered = await dispatchAdminEmailOtp(user!.email, otp);
      if (!delivered) {
        await clearEmailOtp(user!.email);
        return NextResponse.json(
          {
            error: 'Unable to deliver email verification code right now. Please try again later.',
            emailOtpUnavailable: true,
            code: 'EMAIL_OTP_DELIVERY_FAILED',
          },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }
    }

    const challengeToken = jwt.sign(
      {
        jti: challengeJti,
        userId: user!.id,
        email: user!.email,
        role: user!.role,
        tokenVersion: user!.tokenVersion,
        stage: '2FA_CHALLENGE',
      },
      getTemp2faSecret(),
      { expiresIn: '5m' }
    );

    const method = user!.twoFactorMethod || TwoFactorMethod.AUTHENTICATOR_APP;
    return NextResponse.json(
      {
        requiresTwoFactorVerification: true,
        challengeToken,
        method,
        message:
          method === TwoFactorMethod.EMAIL_OTP
            ? 'A 6-digit verification code has been delivered to your registered admin email.'
            : 'Please provide your 2FA verification code to complete sign-in.',
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    if (err instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    console.error('Admin Login Error');
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
