import crypto from 'crypto';

export const ADMIN_PASSWORD_RESET_TOKEN_TTL_MINS = 20;
export const ADMIN_RESET_BCRYPT_COST = 12;

export const NO_STORE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  Expires: '0',
};

/**
 * Computes the irreversible SHA-256 hex digest stored in AdminPasswordResetToken.tokenHash.
 */
export function hashPasswordResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

/**
 * Generates a high-entropy 256-bit URL-safe one-time reset token and its SHA-256 digest.
 * Plaintext tokens must never be persisted or logged.
 */
export function generateOneTimeResetToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  return {
    rawToken,
    tokenHash: hashPasswordResetToken(rawToken),
  };
}

/**
 * Rejects empty, whitespace-containing, or trivially short reset tokens before DB lookup.
 */
export function isValidResetTokenFormat(rawToken: unknown): rawToken is string {
  if (typeof rawToken !== 'string') return false;
  const trimmed = rawToken.trim();
  if (trimmed.length < 32 || trimmed.length > 256) return false;
  return !/\s/.test(trimmed);
}
