import crypto from 'crypto';
import jwt from 'jsonwebtoken';

export interface GoogleTokenPayload {
  iss: string;
  sub: string;
  aud: string;
  email: string;
  email_verified: boolean;
  name?: string;
  picture?: string;
  iat: number;
  exp: number;
  nonce?: string;
}

export interface GoogleAuthResult {
  valid: boolean;
  payload?: GoogleTokenPayload;
  error?: string;
}

export interface GoogleJwk {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null;

async function fetchGoogleJwks(): Promise<GoogleJwk[]> {
  if (cachedJwks && Date.now() < cachedJwks.expiresAt) {
    return cachedJwks.keys;
  }

  const res = await fetch(GOOGLE_JWKS_URL, {
    method: 'GET',
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch Google OIDC public keys (${res.status}).`);
  }

  const data = (await res.json()) as { keys?: GoogleJwk[] };
  if (!data || !Array.isArray(data.keys) || data.keys.length === 0) {
    throw new Error('Google JWKS response did not contain valid public keys.');
  }

  let ttlSeconds = 300;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  if (maxAgeMatch) {
    ttlSeconds = Math.max(60, Math.min(3600, Number(maxAgeMatch[1])));
  }

  cachedJwks = {
    keys: data.keys,
    expiresAt: Date.now() + ttlSeconds * 1000,
  };

  return data.keys;
}

/**
 * Generates an OAuth 2.0 authorization URL for Google Sign-In
 */
export function generateGoogleAuthUrl(redirectUri: string, state: string, nonce: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID is not configured.');
  }

  const rootUrl = 'https://accounts.google.com/o/oauth2/v2/auth';
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'online',
    state,
    nonce,
    prompt: 'select_account',
  });

  return `${rootUrl}?${params.toString()}`;
}

/**
 * Cryptographically validates a Google OIDC ID Token using Google's RS256 JWKS.
 * Verifies RS256 signature, issuer, exact audience (GOOGLE_CLIENT_ID), expiration,
 * email_verified claim, and optional replay nonce.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  expectedNonce?: string,
  options?: { jwksOverride?: GoogleJwk[]; expectedClientId?: string }
): Promise<GoogleAuthResult> {
  try {
    if (!idToken || typeof idToken !== 'string') {
      return { valid: false, error: 'Missing or malformed ID Token string.' };
    }

    const parts = idToken.split('.');
    if (parts.length !== 3) {
      return { valid: false, error: 'Invalid JWT structure: Token must contain header, payload, and signature.' };
    }

    const clientId = (options?.expectedClientId || process.env.GOOGLE_CLIENT_ID || '').trim();
    if (
      !clientId ||
      clientId.startsWith('dev-mock-') ||
      clientId.startsWith('mock-') ||
      clientId.startsWith('placeholder_')
    ) {
      return { valid: false, error: 'Google OAuth Client ID is not securely configured.' };
    }

    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) {
      return { valid: false, error: 'Invalid Google ID Token header: Expected RS256 and key ID (kid).' };
    }

    const jwks = options?.jwksOverride || (await fetchGoogleJwks());
    const matchingJwk = jwks.find((k) => k.kid === header.kid);
    if (!matchingJwk) {
      return { valid: false, error: 'Unable to verify signature: Unknown Google signing key ID.' };
    }

    const publicKey = crypto.createPublicKey({
      key: matchingJwk as unknown as crypto.JsonWebKey,
      format: 'jwk',
    });

    const verified = jwt.verify(idToken, publicKey, {
      algorithms: ['RS256'],
      issuer: ['accounts.google.com', 'https://accounts.google.com'],
      audience: clientId,
    }) as GoogleTokenPayload;

    if (!verified.email) {
      return { valid: false, error: 'Token does not contain an email address.' };
    }

    if (verified.email_verified !== true) {
      return { valid: false, error: 'Google account email address is not verified.' };
    }

    if (expectedNonce && verified.nonce !== expectedNonce) {
      return { valid: false, error: 'Nonce mismatch: Potential replay attack detected.' };
    }

    return { valid: true, payload: verified };
  } catch (error: any) {
    return { valid: false, error: `Google ID token verification failed: ${error.message}` };
  }
}
