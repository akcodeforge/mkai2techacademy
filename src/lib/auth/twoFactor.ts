import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import prisma from '@/lib/prisma';
import {
  getSecurityStore,
  hashRateLimitIdentifier,
} from '@/lib/auth/rateLimit';

const ENCRYPTED_SECRET_PREFIX = 'enc';
const ENCRYPTED_SECRET_VERSION = 'v1';
const AES_GCM_IV_BYTES = 12;
const AES_GCM_TAG_BYTES = 16;
const HKDF_SALT = Buffer.from('mkan2-admin-2fa-totp-salt-v1', 'utf8');
const HKDF_INFO = Buffer.from('aes-256-gcm-totp-secret-v1', 'utf8');
const PLACEHOLDER_KEY_PATTERNS = /^(replace_with|placeholder|changeme|example|test-?key|dummy|default)/i;
const EMAIL_OTP_TTL_SECONDS = 5 * 60;
const EMAIL_OTP_MAX_ATTEMPTS = 5;
const EMAIL_ADDRESS_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AdminEmailOtpTransport {
  isConfigured(): boolean;
  sendEmailOtp(toEmail: string, otp: string): Promise<{ delivered: boolean }>;
}

const defaultResendEmailOtpTransport: AdminEmailOtpTransport = {
  isConfigured() {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const fromAddr = (process.env.EMAIL_FROM_ADDRESS || '').trim();
    if (!apiKey || PLACEHOLDER_KEY_PATTERNS.test(apiKey) || /^(re_placeholder|test|mock)/i.test(apiKey)) {
      return false;
    }
    if (!fromAddr || !EMAIL_ADDRESS_REGEX.test(fromAddr) || PLACEHOLDER_KEY_PATTERNS.test(fromAddr)) {
      return false;
    }
    return true;
  },
  async sendEmailOtp(toEmail: string, otp: string): Promise<{ delivered: boolean }> {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const fromAddr = (process.env.EMAIL_FROM_ADDRESS || '').trim();
    if (!this.isConfigured()) {
      return { delivered: false };
    }
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [toEmail],
          subject: 'M KAI² TECH ACADEMY — Administrator Verification Code',
          text: `Your administrator 2FA verification code is ${otp}. It expires in 5 minutes.`,
        }),
        signal: AbortSignal.timeout(5000),
      });
      return { delivered: res.ok };
    } catch {
      return { delivered: false };
    }
  },
};

let emailOtpTransportOverride: AdminEmailOtpTransport | null = null;

export function setEmailOtpTransportForTests(transport: AdminEmailOtpTransport | null): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Email OTP test transport override is forbidden outside NODE_ENV === "test".');
  }
  emailOtpTransportOverride = transport;
}

function getEmailOtpTransport(): AdminEmailOtpTransport {
  if (process.env.NODE_ENV === 'test' && emailOtpTransportOverride) {
    return emailOtpTransportOverride;
  }
  return defaultResendEmailOtpTransport;
}

export function isEmailOtpDeliveryAvailable(): boolean {
  return getEmailOtpTransport().isConfigured();
}

export class TwoFactorCryptoError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'TwoFactorCryptoError';
    this.code = code;
  }
}

/**
 * Resolves and validates the 32-byte AES-256 encryption key from ADMIN_2FA_ENCRYPTION_KEY.
 * Never falls back to a hardcoded or default key.
 */
export function resolveTwoFactorEncryptionKey(overrideKey?: string): Buffer {
  const raw = (overrideKey !== undefined ? overrideKey : process.env.ADMIN_2FA_ENCRYPTION_KEY || '').trim();

  if (!raw) {
    throw new TwoFactorCryptoError(
      'MISSING_ENCRYPTION_KEY',
      '2FA encryption key is not configured.'
    );
  }

  if (PLACEHOLDER_KEY_PATTERNS.test(raw)) {
    throw new TwoFactorCryptoError(
      'INVALID_ENCRYPTION_KEY',
      '2FA encryption key uses an insecure placeholder value.'
    );
  }

  // 1. Exact 64-hex string -> 32 raw bytes
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  // 2. Strict base64 representation decoding to exact 32 bytes
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(raw) && raw.length >= 43) {
    const decoded = Buffer.from(raw, 'base64');
    if (decoded.length === 32 && decoded.toString('base64').replace(/=+$/, '') === raw.replace(/=+$/, '')) {
      return decoded;
    }
  }

  // 3. Raw UTF-8 key material >= 32 bytes
  const utf8Bytes = Buffer.from(raw, 'utf8');
  if (utf8Bytes.length < 32) {
    throw new TwoFactorCryptoError(
      'WEAK_ENCRYPTION_KEY',
      '2FA encryption key must be at least 32 bytes (or 64 hex chars).'
    );
  }

  if (utf8Bytes.length === 32) {
    return utf8Bytes;
  }

  // Derive deterministic 32-byte subkey via HKDF-SHA256 for >= 33 byte configured keys
  return Buffer.from(crypto.hkdfSync('sha256', utf8Bytes, HKDF_SALT, HKDF_INFO, 32));
}

export function isEncryptedTotpSecret(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(`${ENCRYPTED_SECRET_PREFIX}:${ENCRYPTED_SECRET_VERSION}:`);
}

function decodeStrictBase64Url(segment: string, expectedByteLength?: number): Buffer {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new TwoFactorCryptoError('MALFORMED_CIPHERTEXT', 'Malformed encrypted 2FA secret encoding.');
  }
  const buf = Buffer.from(segment, 'base64url');
  if (buf.length === 0 || buf.toString('base64url') !== segment) {
    throw new TwoFactorCryptoError('MALFORMED_CIPHERTEXT', 'Invalid encrypted 2FA secret segment.');
  }
  if (expectedByteLength !== undefined && buf.length !== expectedByteLength) {
    throw new TwoFactorCryptoError('MALFORMED_CIPHERTEXT', 'Invalid encrypted 2FA secret metadata length.');
  }
  return buf;
}

/**
 * Encrypts a plaintext TOTP secret using AES-256-GCM with a fresh 96-bit random IV.
 * Output format: enc:v1:<iv_b64url>:<tag_b64url>:<ciphertext_b64url>
 */
export function encryptTotpSecret(plaintextSecret: string, overrideKey?: string): string {
  if (!plaintextSecret || typeof plaintextSecret !== 'string' || !plaintextSecret.trim()) {
    throw new TwoFactorCryptoError('INVALID_PLAINTEXT_SECRET', 'Cannot encrypt an empty TOTP secret.');
  }

  const trimmed = plaintextSecret.trim();
  if (trimmed.startsWith(`${ENCRYPTED_SECRET_PREFIX}:`)) {
    throw new TwoFactorCryptoError(
      'ALREADY_ENCRYPTED_SECRET',
      'Refusing to double-encrypt an already versioned TOTP secret.'
    );
  }

  const key = resolveTwoFactorEncryptionKey(overrideKey);
  const iv = crypto.randomBytes(AES_GCM_IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ENCRYPTED_SECRET_PREFIX,
    ENCRYPTED_SECRET_VERSION,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    ciphertext.toString('base64url'),
  ].join(':');
}

/**
 * Decrypts and authenticates an AES-256-GCM versioned TOTP secret.
 * Fails closed on any malformed input, missing prefix, wrong key, or auth tag failure.
 */
export function decryptTotpSecret(encryptedValue: string, overrideKey?: string): string {
  if (!encryptedValue || typeof encryptedValue !== 'string') {
    throw new TwoFactorCryptoError('MISSING_ENCRYPTED_SECRET', 'Encrypted TOTP secret is missing.');
  }

  const parts = encryptedValue.split(':');
  if (parts.length !== 5 || parts[0] !== ENCRYPTED_SECRET_PREFIX || parts[1] !== ENCRYPTED_SECRET_VERSION) {
    throw new TwoFactorCryptoError('MALFORMED_CIPHERTEXT', 'Unsupported or malformed 2FA secret format.');
  }

  const iv = decodeStrictBase64Url(parts[2], AES_GCM_IV_BYTES);
  const authTag = decodeStrictBase64Url(parts[3], AES_GCM_TAG_BYTES);
  const ciphertext = decodeStrictBase64Url(parts[4]);
  const key = resolveTwoFactorEncryptionKey(overrideKey);

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    if (!plaintext) {
      throw new TwoFactorCryptoError('DECRYPTION_FAILED', 'Decrypted TOTP secret is empty.');
    }
    return plaintext;
  } catch (err) {
    if (err instanceof TwoFactorCryptoError) {
      throw err;
    }
    throw new TwoFactorCryptoError('DECRYPTION_FAILED', 'Failed to decrypt or authenticate 2FA secret.');
  }
}

/**
 * Generates TOTP secret and QR code URL for Authenticator apps
 */
export async function generateTotpSetup(userEmail: string): Promise<{
  secret: string;
  otpauthUrl: string;
  qrCodeDataUrl: string;
}> {
  const secret = authenticator.generateSecret();
  const issuer = 'M KAI² TECH ACADEMY';
  const otpauthUrl = authenticator.keyuri(userEmail, issuer, secret);
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl);

  return { secret, otpauthUrl, qrCodeDataUrl };
}

/**
 * Verifies a 6-digit TOTP token against a plaintext base32 secret
 */
export function verifyTotp(token: string, secret: string): boolean {
  try {
    if (!token || !secret) return false;
    return authenticator.check(token, secret);
  } catch {
    return false;
  }
}

/**
 * Decrypts a stored versioned TOTP secret and verifies a 6-digit TOTP token.
 * Fails closed on any decryption error without exposing secrets or key errors.
 */
export function verifyEncryptedTotp(token: string, encryptedSecret: string, overrideKey?: string): boolean {
  const plaintextSecret = decryptTotpSecret(encryptedSecret, overrideKey);
  return verifyTotp(token, plaintextSecret);
}

function hashEmailOtp(cleanEmail: string, otp: string): string {
  return crypto
    .createHash('sha256')
    .update(`email-otp:${cleanEmail}:${otp}`, 'utf8')
    .digest('hex');
}

/**
 * Generates a CSPRNG 6-digit Email OTP and stores ONLY its SHA-256 digest in Upstash Redis (5m TTL).
 * Refuses to generate/store an OTP unless a verified email delivery transport is configured.
 */
export async function generateEmailOtp(userEmail: string): Promise<string> {
  if (!isEmailOtpDeliveryAvailable()) {
    throw new TwoFactorCryptoError(
      'EMAIL_OTP_UNAVAILABLE',
      'Email OTP delivery is not configured.'
    );
  }
  const cleanEmail = userEmail.toLowerCase().trim();
  const otp = crypto.randomInt(100000, 1000000).toString();
  const key = hashRateLimitIdentifier('email-otp', cleanEmail);
  const payload = JSON.stringify({
    hash: hashEmailOtp(cleanEmail, otp),
    attempts: 0,
  });
  await getSecurityStore().setKeyEx(key, payload, EMAIL_OTP_TTL_SECONDS);
  return otp;
}

/**
 * Dispatches an Email OTP using the configured email transport without logging the OTP.
 */
export async function dispatchAdminEmailOtp(userEmail: string, otp: string): Promise<boolean> {
  const transport = getEmailOtpTransport();
  if (!transport.isConfigured()) {
    return false;
  }
  try {
    const res = await transport.sendEmailOtp(userEmail.toLowerCase().trim(), otp);
    return Boolean(res?.delivered);
  } catch {
    return false;
  }
}

export async function clearEmailOtp(userEmail: string): Promise<void> {
  const cleanEmail = userEmail.toLowerCase().trim();
  await getSecurityStore().delKey(hashRateLimitIdentifier('email-otp', cleanEmail));
}

/**
 * Verifies an Email OTP from shared Upstash Redis storage with attempt capping and constant-time comparison.
 */
export async function verifyEmailOtp(userEmail: string, candidateOtp: string): Promise<boolean> {
  const cleanEmail = userEmail.toLowerCase().trim();
  const cleanCandidate = typeof candidateOtp === 'string' ? candidateOtp.trim() : '';
  if (!/^\d{6}$/.test(cleanCandidate)) {
    return false;
  }

  const store = getSecurityStore();
  const key = hashRateLimitIdentifier('email-otp', cleanEmail);
  const rawRecord = await store.getKey(key);
  if (!rawRecord) return false;

  let parsed: { hash?: string; attempts?: number };
  try {
    parsed = JSON.parse(rawRecord);
  } catch {
    await store.delKey(key);
    return false;
  }

  if (typeof parsed.hash !== 'string' || !/^[0-9a-f]{64}$/i.test(parsed.hash)) {
    await store.delKey(key);
    return false;
  }

  const attempts = typeof parsed.attempts === 'number' ? parsed.attempts : 0;
  if (attempts >= EMAIL_OTP_MAX_ATTEMPTS) {
    await store.delKey(key);
    return false;
  }

  const candidateBuf = Buffer.from(hashEmailOtp(cleanEmail, cleanCandidate), 'hex');
  const storedBuf = Buffer.from(parsed.hash, 'hex');
  const isValid =
    candidateBuf.length === storedBuf.length && crypto.timingSafeEqual(candidateBuf, storedBuf);

  if (isValid) {
    await store.delKey(key);
    return true;
  }

  const nextAttempts = attempts + 1;
  if (nextAttempts >= EMAIL_OTP_MAX_ATTEMPTS) {
    await store.delKey(key);
  } else {
    const pttlMs = await store.getKeyPttl(key);
    const ttlSeconds = pttlMs > 0 ? Math.max(1, Math.ceil(pttlMs / 1000)) : EMAIL_OTP_TTL_SECONDS;
    await store.setKeyEx(key, JSON.stringify({ hash: parsed.hash, attempts: nextAttempts }), ttlSeconds);
  }
  return false;
}

/**
 * Generates a set of single-use backup recovery codes
 * Returns plaintext codes to display once to the admin, and hashed codes to store in DB.
 */
export async function generateBackupRecoveryCodes(count: number = 8): Promise<{
  plaintextCodes: string[];
  hashedCodes: string[];
}> {
  const plaintextCodes: string[] = [];
  const hashedCodes: string[] = [];
  const seen = new Set<string>();

  while (plaintextCodes.length < count) {
    const raw = crypto.randomBytes(4).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    if (seen.has(formatted)) continue;
    seen.add(formatted);
    plaintextCodes.push(formatted);
    const hash = await bcrypt.hash(formatted, 10);
    hashedCodes.push(hash);
  }

  return { plaintextCodes, hashedCodes };
}

/**
 * Atomically verifies and consumes a single-use backup recovery code inside a transaction
 * using an optimistic equality guard on recoveryCodes so concurrent requests cannot reuse a code.
 */
export async function verifyAndConsumeRecoveryCode(userId: string, candidateCode: string): Promise<boolean> {
  const cleanCandidate = typeof candidateCode === 'string' ? candidateCode.trim().toUpperCase() : '';
  if (!cleanCandidate) return false;

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { recoveryCodes: true },
    });

    if (!user || !Array.isArray(user.recoveryCodes) || user.recoveryCodes.length === 0) {
      return false;
    }

    const existingHashes: string[] = [...user.recoveryCodes];
    let matchedIndex = -1;

    for (let i = 0; i < existingHashes.length; i++) {
      const isMatch = await bcrypt.compare(cleanCandidate, existingHashes[i]);
      if (isMatch) {
        matchedIndex = i;
        break;
      }
    }

    if (matchedIndex === -1) {
      return false;
    }

    const remainingHashes = existingHashes.filter((_, idx) => idx !== matchedIndex);
    const updated = await tx.user.updateMany({
      where: {
        id: userId,
        recoveryCodes: { equals: existingHashes },
      },
      data: { recoveryCodes: remainingHashes },
    });

    return updated.count === 1;
  });
}
