import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { UserRole } from '@/lib/types';
import { signSessionToken, createSessionCookie } from '@/lib/auth/session';
import { verifyGoogleIdToken } from '@/lib/auth/googleOAuth';
import { resolveClientIp } from '@/lib/auth/clientIp';
import {
  getSecurityStore,
  NO_STORE_HEADERS,
  RateLimitServiceUnavailableError,
  rateLimitExceededResponse,
  rateLimitServiceUnavailableResponse,
  readJsonBodyWithLimit,
  reportAuthSecurityEvent,
} from '@/lib/auth/rateLimit';

const OAUTH_WINDOW_SECONDS = 15 * 60;
const OAUTH_IP_MAX_REQUESTS = 30;

/**
 * Handles Google OAuth Login / Registration via verified Google OIDC ID Token.
 * Never trusts client-submitted email/name; verifies RS256 signature, issuer,
 * exact audience, expiration, and email_verified claim via Google JWKS.
 */
export async function POST(req: NextRequest) {
  try {
    const clientIp = resolveClientIp(req);
    const store = getSecurityStore();
    const ipLimit = await store.limitSlidingWindow(
      'google-oauth-ip',
      clientIp.bucketId,
      OAUTH_IP_MAX_REQUESTS,
      OAUTH_WINDOW_SECONDS
    );
    if (!ipLimit.allowed) {
      await reportAuthSecurityEvent({
        action: 'AUTH_RATE_LIMIT_TRIGGERED',
        endpoint: '/api/auth/google',
        dedupKey: `oauth-ip:${clientIp.bucketId}`,
        auditIp: clientIp.auditIp,
        userAgent: req.headers?.get?.('user-agent'),
        metadata: { scope: 'ip', limit: OAUTH_IP_MAX_REQUESTS },
        store,
      });
      return rateLimitExceededResponse({
        limit: ipLimit.limit,
        remaining: ipLimit.remaining,
        resetMs: ipLimit.resetMs,
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      });
    }

    const bodyRes = await readJsonBodyWithLimit(req, 16384);
    if (!bodyRes.ok) return bodyRes.response;

    const { idToken, nonce } = bodyRes.data || {};

    if (!idToken || typeof idToken !== 'string') {
      return NextResponse.json(
        { error: 'A valid Google ID Token (idToken) is required.' },
        { status: 400 }
      );
    }

    const verification = await verifyGoogleIdToken(
      idToken,
      typeof nonce === 'string' && nonce.trim() ? nonce.trim() : undefined
    );

    if (!verification.valid || !verification.payload) {
      return NextResponse.json(
        { error: verification.error || 'Authentication failed: Invalid Google ID Token.' },
        { status: 401 }
      );
    }

    const cleanEmail = verification.payload.email.toLowerCase().trim();
    const displayName = (verification.payload.name || cleanEmail.split('@')[0]).trim();
    const avatarUrl = verification.payload.picture || null;

    // Existing account lookup or Student creation
    let user = await prisma.user.findUnique({
      where: { email: cleanEmail },
      include: { studentProfile: true, adminProfile: true },
    });

    if (user && (!user.isActive || user.deletedAt !== null)) {
      return NextResponse.json(
        { error: 'Account is inactive or has been deactivated. Please contact support.' },
        { status: 403 }
      );
    }

    let isNewStudent = false;

    if (!user) {
      isNewStudent = true;
      const referralPrefix = displayName.replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase() || 'MKAN';
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      const referralCode = `${referralPrefix}${randomSuffix}`;

      user = await prisma.user.create({
        data: {
          email: cleanEmail,
          name: displayName,
          avatarUrl,
          role: UserRole.STUDENT,
          studentProfile: {
            create: {
              referralCode,
              isVerified: true,
            },
          },
          preferences: {
            create: {},
          },
        },
        include: { studentProfile: true, adminProfile: true },
      });
    }

    // Mandatory Admin 2FA Protection:
    // Even if an admin signs in via Google OAuth, twoFactorVerified is strictly FALSE!
    const isAdmin = user.role === UserRole.SUPER_ADMIN || user.role === UserRole.BATCH_ADMIN;

    const token = signSessionToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
      avatarUrl: user.avatarUrl,
      twoFactorVerified: false, // 2FA is NEVER bypassed through Google OAuth
      tokenVersion: user.tokenVersion,
    });

    const cookieData = createSessionCookie(token);

    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatarUrl: user.avatarUrl,
        isNewStudent,
        isAdmin,
        requiresTwoFactor: isAdmin,
        profileCompleted: !!(user.studentProfile?.mobile && user.studentProfile?.state),
      },
    });

    response.cookies.set(cookieData.name, cookieData.value, cookieData.options);
    return response;
  } catch (error: any) {
    if (error instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    console.error('Google Auth Error');
    return NextResponse.json(
      { error: 'Authentication failed.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
