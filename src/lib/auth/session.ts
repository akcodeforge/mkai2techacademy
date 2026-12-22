import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import { cookies } from 'next/headers';
import { SessionUser, UserRole } from '@/lib/types';

export const SESSION_COOKIE_NAME = 'mkan2_session';

declare global {
  // eslint-disable-next-line no-var
  var __mkan2DevJwtSecret: string | undefined;
}

/**
 * Resolves the JWT signing secret.
 * Fails closed in production if NEXTAUTH_SECRET is missing.
 */
export function getJwtSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET?.trim();
  if (secret) {
    return secret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('Security Error: NEXTAUTH_SECRET must be explicitly configured in production.');
  }

  if (!globalThis.__mkan2DevJwtSecret) {
    globalThis.__mkan2DevJwtSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalThis.__mkan2DevJwtSecret;
}

export interface JWTPayload extends SessionUser {
  iat?: number;
  exp?: number;
}

/**
 * Creates a signed JWT session token
 */
export function signSessionToken(user: SessionUser, expiresIn: SignOptions['expiresIn'] = '30d'): string {
  const payload: SessionUser = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    avatarUrl: user.avatarUrl,
    twoFactorVerified: user.twoFactorVerified ?? false,
    lastActiveTimestamp: Date.now(),
    tokenVersion: typeof user.tokenVersion === 'number' ? user.tokenVersion : 0,
  };

  const options: SignOptions = { expiresIn };
  return jwt.sign(payload, getJwtSecret(), options);
}

/**
 * Verifies a JWT session token and checks admin inactivity timeout
 */
export function verifySessionToken(token: string, adminTimeoutMins?: number): SessionUser | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as JWTPayload;

    // Check admin inactivity timeout if applicable
    if (decoded.role === UserRole.SUPER_ADMIN || decoded.role === UserRole.BATCH_ADMIN) {
      const timeoutLimitMs = (adminTimeoutMins || 30) * 60 * 1000;
      const lastActive = decoded.lastActiveTimestamp || 0;
      if (Date.now() - lastActive > timeoutLimitMs) {
        // Inactivity timeout exceeded
        return null;
      }
    }

    return {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role as UserRole,
      avatarUrl: decoded.avatarUrl,
      twoFactorVerified: decoded.twoFactorVerified,
      lastActiveTimestamp: decoded.lastActiveTimestamp,
      tokenVersion: decoded.tokenVersion,
    };
  } catch (error) {
    return null;
  }
}

/**
 * Retrieves the current session user from the incoming cookie
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  return verifySessionToken(token);
}

/**
 * Creates session cookie headers for response
 */
export function createSessionCookie(token: string): { name: string; value: string; options: any } {
  return {
    name: SESSION_COOKIE_NAME,
    value: token,
    options: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60, // 30 days (2592000s)
    },
  };
}

/**
 * Creates an expired cookie to clear session on logout
 */
export function clearSessionCookie(): { name: string; value: string; options: any } {
  return {
    name: SESSION_COOKIE_NAME,
    value: '',
    options: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    },
  };
}
