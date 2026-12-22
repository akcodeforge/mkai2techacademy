import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { UserRole } from '@/lib/types';
import { signSessionToken, createSessionCookie } from '@/lib/auth/session';
import { verifyGoogleIdToken } from '@/lib/auth/googleOAuth';
import { resolveClientIp } from '@/lib/auth/clientIp';
import {
  getSecurityStore,
  RateLimitServiceUnavailableError,
  rateLimitExceededResponse,
  rateLimitServiceUnavailableResponse,
  reportAuthSecurityEvent,
} from '@/lib/auth/rateLimit';

const OAUTH_WINDOW_SECONDS = 15 * 60;
const OAUTH_IP_MAX_REQUESTS = 30;

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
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
        endpoint: '/api/auth/google/callback',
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
  } catch (err) {
    if (err instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    throw err;
  }

  const url = req.nextUrl;
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  const origin = url.origin || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

  if (error) {
    return NextResponse.redirect(`${origin}/auth/login?error=${encodeURIComponent(error)}`);
  }

  // 1. Anti-CSRF State Validation
  const storedState = req.cookies.get('oauth_state')?.value;
  const storedNonce = req.cookies.get('oauth_nonce')?.value;

  if (!state || !storedState || state !== storedState) {
    return NextResponse.json(
      { error: 'Security Violation: OAuth state parameter mismatch or missing (CSRF protection).' },
      { status: 403 }
    );
  }

  // 2. Google Token Exchange & Verification
  let email = '';
  let name = '';
  let picture: string | null = null;

  if (process.env.NODE_ENV !== 'production' && code && code.startsWith('test_oauth_code_')) {
    // Development verification code decoding (strictly disabled in production)
    const decodedPayload = JSON.parse(Buffer.from(code.replace('test_oauth_code_', ''), 'base64').toString('utf8'));
    email = decodedPayload.email;
    name = decodedPayload.name;
    picture = decodedPayload.picture || null;
  } else {
    const clientId = process.env.GOOGLE_CLIENT_ID || '';
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET || '';
    const isRealGoogleConfig =
      Boolean(clientId) &&
      Boolean(clientSecret) &&
      !clientId.startsWith('dev-mock-') &&
      !clientId.startsWith('mock-') &&
      !clientId.startsWith('placeholder_');

    if (process.env.NODE_ENV === 'production' && !isRealGoogleConfig) {
      return NextResponse.redirect(
        `${origin}/auth/login?error=${encodeURIComponent('Google OAuth is not configured for production.')}`
      );
    }

    if (isRealGoogleConfig) {
      if (!code) {
        return NextResponse.redirect(`${origin}/auth/login?error=${encodeURIComponent('Missing authorization code from Google.')}`);
      }

      const redirectUri = `${origin}/api/auth/google/callback`;
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });

      if (!tokenRes.ok) {
        return NextResponse.redirect(
          `${origin}/auth/login?error=${encodeURIComponent('Failed to exchange authorization code with Google.')}`
        );
      }

      const tokenData = await tokenRes.json();
      const verified = await verifyGoogleIdToken(tokenData.id_token, storedNonce);
      if (!verified.valid || !verified.payload) {
        return NextResponse.redirect(
          `${origin}/auth/login?error=${encodeURIComponent(verified.error || 'Google ID token verification failed.')}`
        );
      }

      email = verified.payload.email;
      name = verified.payload.name || email.split('@')[0];
      picture = verified.payload.picture || null;
    } else {
      // Offline/mock fallback when mock credentials are active
      email = 'student.oauth.verified@gmail.com';
      name = 'Verified Google Student';
    }
  }

  if (!email) {
    return NextResponse.redirect(`${origin}/auth/login?error=${encodeURIComponent('Google account email is required.')}`);
  }

  const cleanEmail = email.toLowerCase().trim();

  // 3. User Lookup or Creation (no duplicate accounts)
  let user = await prisma.user.findUnique({
    where: { email: cleanEmail },
    include: { studentProfile: true, adminProfile: true },
  });

  if (user && (!user.isActive || user.deletedAt)) {
    const suspendedRes = NextResponse.redirect(
      `${origin}/auth/login?error=${encodeURIComponent('Your account is inactive or suspended. Please contact support.')}`
    );
    suspendedRes.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    suspendedRes.headers.set('Pragma', 'no-cache');
    return suspendedRes;
  }

  if (user && user.mustChangePassword) {
    const loginPath =
      user.role === UserRole.SUPER_ADMIN || user.role === UserRole.BATCH_ADMIN
        ? '/admin/login'
        : '/auth/login';
    const mustChangeRes = NextResponse.redirect(
      `${origin}${loginPath}?error=${encodeURIComponent('Password reset required before signing in.')}`
    );
    mustChangeRes.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    mustChangeRes.headers.set('Pragma', 'no-cache');
    return mustChangeRes;
  }

  let isNew = false;
  if (!user) {
    isNew = true;
    const referralPrefix = name.replace(/[^a-zA-Z]/g, '').slice(0, 4).toUpperCase() || 'MKAN';
    const referralCode = `${referralPrefix}${Math.floor(1000 + Math.random() * 9000)}`;

    user = await prisma.user.create({
      data: {
        email: cleanEmail,
        name,
        avatarUrl: picture,
        role: UserRole.STUDENT,
        studentProfile: {
          create: {
            referralCode,
            isVerified: true,
          },
        },
        preferences: { create: {} },
      },
      include: { studentProfile: true, adminProfile: true },
    });
  }

  // 4. Mandatory Admin 2FA Protection
  // If user is an Admin, Google login sets twoFactorVerified = false
  const isAdmin = user.role === UserRole.SUPER_ADMIN || user.role === UserRole.BATCH_ADMIN;

  const sessionToken = signSessionToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role as UserRole,
    avatarUrl: user.avatarUrl,
    twoFactorVerified: false, // 2FA is NEVER bypassed through Google OAuth
    tokenVersion: user.tokenVersion,
  });

  const cookieData = createSessionCookie(sessionToken);

  // Redirect target
  const needsProfileCompletion = !isAdmin && !user.studentProfile?.mobile;
  const destination = isAdmin
    ? '/admin/login?requires2fa=true'
    : needsProfileCompletion
    ? '/student/complete-profile'
    : '/student/dashboard';
  const response = NextResponse.redirect(`${origin}${destination}`);
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  response.headers.set('Pragma', 'no-cache');

  response.cookies.set(cookieData.name, cookieData.value, cookieData.options);
  response.cookies.delete('oauth_state');
  response.cookies.delete('oauth_nonce');

  return response;
}
