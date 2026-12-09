import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { generateGoogleAuthUrl } from '@/lib/auth/googleOAuth';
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
        endpoint: '/api/auth/google/signin',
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

    const configuredOrigin = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
    const origin = configuredOrigin || req.nextUrl.origin || 'http://localhost:3000';
    const redirectUri = `${origin}/api/auth/google/callback`;

    const state = crypto.randomBytes(16).toString('hex');
    const nonce = crypto.randomBytes(16).toString('hex');

    const authUrl = generateGoogleAuthUrl(redirectUri, state, nonce);

    const response = NextResponse.redirect(authUrl);
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    response.headers.set('Pragma', 'no-cache');

    response.cookies.set('oauth_state', state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 10,
      path: '/',
    });

    response.cookies.set('oauth_nonce', nonce, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 10,
      path: '/',
    });

    return response;
  } catch (err) {
    if (err instanceof RateLimitServiceUnavailableError) {
      console.error('RATE_LIMIT_STORE_UNAVAILABLE');
      return rateLimitServiceUnavailableResponse();
    }
    return NextResponse.json({ error: 'Authentication redirect failed.' }, { status: 500 });
  }
}
