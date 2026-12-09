import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';
import { Ratelimit } from '@upstash/ratelimit';
import { logAuditEvent } from '@/lib/audit/auditLogger';
import { NO_STORE_HEADERS } from '@/lib/auth/adminPasswordReset';

export { NO_STORE_HEADERS };

export class RateLimitServiceUnavailableError extends Error {
  constructor(message = 'Distributed rate-limit store is unavailable.') {
    super(message);
    this.name = 'RateLimitServiceUnavailableError';
  }
}

export interface SlidingWindowResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetMs: number;
  retryAfterSeconds: number;
}

export interface FailureCounterState {
  blocked: boolean;
  count: number;
  remaining: number;
  retryAfterSeconds: number;
}

export interface DistributedSecurityStore {
  limitSlidingWindow(
    prefix: string,
    identifier: string,
    maxRequests: number,
    windowSeconds: number
  ): Promise<SlidingWindowResult>;
  incrementFailureCounter(
    key: string,
    windowSeconds: number
  ): Promise<{ count: number; ttlMs: number; retryAfterSeconds: number }>;
  getFailureCounter(
    key: string,
    maxFailures: number
  ): Promise<FailureCounterState>;
  getKey(key: string): Promise<string | null>;
  setKeyEx(key: string, value: string, ttlSeconds: number): Promise<void>;
  setKeyPx(key: string, value: string, ttlMs: number): Promise<void>;
  setKeyNxEx(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  getKeyPttl(key: string): Promise<number>;
  delKey(key: string): Promise<void>;
}

const ATOMIC_INCR_PEXPIRE_LUA = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {c, ttl}
`;

/**
 * Privacy-preserving deterministic Redis key builder (SHA-256 hashed identifier).
 */
export function hashRateLimitIdentifier(namespace: string, rawValue: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${namespace}:${rawValue}`, 'utf8')
    .digest('hex');
  return `rl:v1:${namespace}:${digest.slice(0, 32)}`;
}

class UpstashDistributedSecurityStore implements DistributedSecurityStore {
  private redis: Redis | null = null;
  private limiters = new Map<string, Ratelimit>();

  private getRedisClient(): Redis {
    if (this.redis) return this.redis;

    const url = (process.env.UPSTASH_REDIS_REST_URL || '').trim();
    const token = (process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();

    if (!url || !token || !url.startsWith('https://')) {
      throw new RateLimitServiceUnavailableError(
        'Upstash Redis REST credentials are missing or invalid.'
      );
    }

    this.redis = new Redis({ url, token });
    return this.redis;
  }

  private getLimiter(prefix: string, maxRequests: number, windowSeconds: number): Ratelimit {
    const cacheKey = `${prefix}:${maxRequests}:${windowSeconds}`;
    const existing = this.limiters.get(cacheKey);
    if (existing) return existing;

    const limiter = new Ratelimit({
      redis: this.getRedisClient(),
      limiter: Ratelimit.slidingWindow(maxRequests, `${windowSeconds} s`),
      prefix: `rl:v1:${prefix}`,
      analytics: false,
    });
    this.limiters.set(cacheKey, limiter);
    return limiter;
  }

  async limitSlidingWindow(
    prefix: string,
    identifier: string,
    maxRequests: number,
    windowSeconds: number
  ): Promise<SlidingWindowResult> {
    try {
      const limiter = this.getLimiter(prefix, maxRequests, windowSeconds);
      const res = await limiter.limit(identifier);
      const nowMs = Date.now();
      const resetMs = typeof res.reset === 'number' ? res.reset : nowMs + windowSeconds * 1000;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - nowMs) / 1000));
      return {
        allowed: Boolean(res.success),
        limit: res.limit,
        remaining: Math.max(0, res.remaining),
        resetMs,
        retryAfterSeconds,
      };
    } catch (err) {
      if (err instanceof RateLimitServiceUnavailableError) throw err;
      throw new RateLimitServiceUnavailableError('Upstash rate-limit check failed.');
    }
  }

  async incrementFailureCounter(
    key: string,
    windowSeconds: number
  ): Promise<{ count: number; ttlMs: number; retryAfterSeconds: number }> {
    try {
      const client = this.getRedisClient();
      const windowMs = Math.max(1000, windowSeconds * 1000);
      const raw = (await client.eval(ATOMIC_INCR_PEXPIRE_LUA, [key], [windowMs])) as [
        number | string,
        number | string,
      ];
      const count = Number(raw?.[0] ?? 1);
      const ttlMs = Math.max(1000, Number(raw?.[1] ?? windowMs));
      return {
        count,
        ttlMs,
        retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
      };
    } catch (err) {
      if (err instanceof RateLimitServiceUnavailableError) throw err;
      throw new RateLimitServiceUnavailableError('Upstash failure-counter update failed.');
    }
  }

  async getFailureCounter(key: string, maxFailures: number): Promise<FailureCounterState> {
    try {
      const client = this.getRedisClient();
      const [rawVal, rawPttl] = await Promise.all([client.get<string | number>(key), client.pttl(key)]);
      const count = rawVal === null || rawVal === undefined ? 0 : Number(rawVal);
      if (!Number.isFinite(count) || count <= 0) {
        return { blocked: false, count: 0, remaining: maxFailures, retryAfterSeconds: 0 };
      }
      const ttlMs = typeof rawPttl === 'number' && rawPttl > 0 ? rawPttl : 0;
      if (ttlMs === 0 && rawPttl === -2) {
        return { blocked: false, count: 0, remaining: maxFailures, retryAfterSeconds: 0 };
      }
      const blocked = count >= maxFailures;
      return {
        blocked,
        count,
        remaining: Math.max(0, maxFailures - count),
        retryAfterSeconds: blocked ? Math.max(1, Math.ceil((ttlMs || 60_000) / 1000)) : 0,
      };
    } catch (err) {
      if (err instanceof RateLimitServiceUnavailableError) throw err;
      throw new RateLimitServiceUnavailableError('Upstash failure-counter lookup failed.');
    }
  }

  async getKey(key: string): Promise<string | null> {
    try {
      const client = this.getRedisClient();
      const val = await client.get<string>(key);
      return val === null || val === undefined ? null : String(val);
    } catch (err) {
      if (err instanceof RateLimitServiceUnavailableError) throw err;
      throw new RateLimitServiceUnavailableError('Upstash get failed.');
    }
  }

  async setKeyEx(key: string, value: string, ttlSeconds: number): Promise<void> {
    try {
      const client = this.getRedisClient();
      await client.set(key, value, { ex: Math.max(1, Math.ceil(ttlSeconds)) });
    } catch (err) {
      if (err instanceof RateLimitServiceUnavailableError) throw err;
      throw new RateLimitServiceUnavailableError('Upstash set failed.');
    }
  }

  async setKeyPx(key: string, value: string, ttlMs: number): Promise<void> {
    try {
      const client = this.getRedisClient();
      await client.set(key, value, { px: Math.max(1000, Math.ceil(ttlMs)) });
    } catch (err) {
      if (err instanceof RateLimitServiceUnavailableError) throw err;
      throw new RateLimitServiceUnavailableError('Upstash setPx failed.');
    }
  }

  async setKeyNxEx(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    try {
      const client = this.getRedisClient();
      const res = await client.set(key, value, {
        nx: true,
        ex: Math.max(1, Math.ceil(ttlSeconds)),
      });
      return res === 'OK';
    } catch (err) {
      if (err instanceof RateLimitServiceUnavailableError) throw err;
      throw new RateLimitServiceUnavailableError('Upstash setNxEx failed.');
    }
  }

  async getKeyPttl(key: string): Promise<number> {
    try {
      const client = this.getRedisClient();
      const pttl = await client.pttl(key);
      return typeof pttl === 'number' ? pttl : -2;
    } catch (err) {
      if (err instanceof RateLimitServiceUnavailableError) throw err;
      throw new RateLimitServiceUnavailableError('Upstash pttl failed.');
    }
  }

  async delKey(key: string): Promise<void> {
    try {
      const client = this.getRedisClient();
      await client.del(key);
    } catch (err) {
      if (err instanceof RateLimitServiceUnavailableError) throw err;
      throw new RateLimitServiceUnavailableError('Upstash del failed.');
    }
  }
}

export interface TestDistributedStore extends DistributedSecurityStore {
  setSimulatedOutage(down: boolean): void;
  advanceClockMs(deltaMs: number): void;
  clearAll(): void;
  keysSnapshot(): string[];
}

/**
 * Deterministic in-process test adapter strictly for NODE_ENV === 'test'.
 * Never automatically selected in development or production.
 */
export function createTestDistributedStore(initialNowMs = Date.now()): TestDistributedStore {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Test rate-limit store can only be created when NODE_ENV === "test".');
  }

  let nowOffsetMs = 0;
  let simulatedOutage = false;
  const kv = new Map<string, { value: string; expiresAtMs: number }>();
  const slidingHits = new Map<string, number[]>();

  const now = () => (initialNowMs > 0 ? Date.now() + nowOffsetMs : Date.now() + nowOffsetMs);

  const ensureOnline = () => {
    if (simulatedOutage) {
      throw new RateLimitServiceUnavailableError('Simulated Upstash Redis outage.');
    }
  };

  const pruneKey = (key: string) => {
    const rec = kv.get(key);
    if (!rec) return null;
    if (rec.expiresAtMs <= now()) {
      kv.delete(key);
      return null;
    }
    return rec;
  };

  return {
    setSimulatedOutage(down: boolean) {
      simulatedOutage = down;
    },
    advanceClockMs(deltaMs: number) {
      nowOffsetMs += deltaMs;
    },
    clearAll() {
      kv.clear();
      slidingHits.clear();
    },
    keysSnapshot() {
      return [...kv.keys(), ...slidingHits.keys()];
    },
    async limitSlidingWindow(prefix, identifier, maxRequests, windowSeconds) {
      ensureOnline();
      const k = `rl:v1:${prefix}:${identifier}`;
      const curNow = now();
      const windowMs = windowSeconds * 1000;
      const cutoff = curNow - windowMs;
      const existing = (slidingHits.get(k) || []).filter((ts) => ts > cutoff);
      if (existing.length >= maxRequests) {
        const oldest = existing[0] ?? curNow;
        const resetMs = oldest + windowMs;
        slidingHits.set(k, existing);
        return {
          allowed: false,
          limit: maxRequests,
          remaining: 0,
          resetMs,
          retryAfterSeconds: Math.max(1, Math.ceil((resetMs - curNow) / 1000)),
        };
      }
      existing.push(curNow);
      slidingHits.set(k, existing);
      const resetMs = (existing[0] ?? curNow) + windowMs;
      return {
        allowed: true,
        limit: maxRequests,
        remaining: Math.max(0, maxRequests - existing.length),
        resetMs,
        retryAfterSeconds: Math.max(1, Math.ceil((resetMs - curNow) / 1000)),
      };
    },
    async incrementFailureCounter(key, windowSeconds) {
      ensureOnline();
      const curNow = now();
      const existing = pruneKey(key);
      const windowMs = Math.max(1000, windowSeconds * 1000);
      if (!existing) {
        kv.set(key, { value: '1', expiresAtMs: curNow + windowMs });
        return { count: 1, ttlMs: windowMs, retryAfterSeconds: Math.max(1, Math.ceil(windowMs / 1000)) };
      }
      const nextCount = (Number(existing.value) || 0) + 1;
      existing.value = String(nextCount);
      const ttlMs = Math.max(1000, existing.expiresAtMs - curNow);
      return {
        count: nextCount,
        ttlMs,
        retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
      };
    },
    async getFailureCounter(key, maxFailures) {
      ensureOnline();
      const curNow = now();
      const existing = pruneKey(key);
      if (!existing) {
        return { blocked: false, count: 0, remaining: maxFailures, retryAfterSeconds: 0 };
      }
      const count = Number(existing.value) || 0;
      const blocked = count >= maxFailures;
      const ttlMs = Math.max(0, existing.expiresAtMs - curNow);
      return {
        blocked,
        count,
        remaining: Math.max(0, maxFailures - count),
        retryAfterSeconds: blocked ? Math.max(1, Math.ceil(ttlMs / 1000)) : 0,
      };
    },
    async getKey(key) {
      ensureOnline();
      return pruneKey(key)?.value ?? null;
    },
    async setKeyEx(key, value, ttlSeconds) {
      ensureOnline();
      kv.set(key, { value, expiresAtMs: now() + Math.max(1, ttlSeconds) * 1000 });
    },
    async setKeyPx(key, value, ttlMs) {
      ensureOnline();
      kv.set(key, { value, expiresAtMs: now() + Math.max(1000, ttlMs) });
    },
    async setKeyNxEx(key, value, ttlSeconds) {
      ensureOnline();
      if (pruneKey(key)) return false;
      kv.set(key, { value, expiresAtMs: now() + Math.max(1, ttlSeconds) * 1000 });
      return true;
    },
    async getKeyPttl(key) {
      ensureOnline();
      const rec = pruneKey(key);
      if (!rec) return -2;
      return Math.max(1, rec.expiresAtMs - now());
    },
    async delKey(key) {
      ensureOnline();
      kv.delete(key);
    },
  };
}

const defaultUpstashStore = new UpstashDistributedSecurityStore();
let testStoreOverride: DistributedSecurityStore | null = null;

export function setSecurityStoreForTests(store: DistributedSecurityStore | null): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Test security store override is forbidden outside NODE_ENV === "test".');
  }
  testStoreOverride = store;
}

export function getSecurityStore(): DistributedSecurityStore {
  if (process.env.NODE_ENV === 'test' && testStoreOverride) {
    return testStoreOverride;
  }
  return defaultUpstashStore;
}

export function rateLimitExceededResponse(params: {
  limit?: number;
  remaining?: number;
  retryAfterSeconds: number;
  resetMs?: number;
  message?: string;
}): NextResponse {
  const retryAfter = Math.max(1, Math.ceil(params.retryAfterSeconds));
  const headers: Record<string, string> = {
    ...NO_STORE_HEADERS,
    'Retry-After': String(retryAfter),
  };
  if (typeof params.limit === 'number') {
    headers['X-RateLimit-Limit'] = String(params.limit);
  }
  if (typeof params.remaining === 'number') {
    headers['X-RateLimit-Remaining'] = String(Math.max(0, params.remaining));
  }
  if (typeof params.resetMs === 'number') {
    headers['X-RateLimit-Reset'] = String(Math.ceil(params.resetMs / 1000));
  }
  return NextResponse.json(
    {
      error: params.message || 'Too many authentication attempts. Please try again later.',
    },
    { status: 429, headers }
  );
}

export function rateLimitServiceUnavailableResponse(): NextResponse {
  return NextResponse.json(
    {
      error: 'Authentication security service is temporarily unavailable. Please try again shortly.',
    },
    {
      status: 503,
      headers: {
        ...NO_STORE_HEADERS,
        'Retry-After': '30',
      },
    }
  );
}

/**
 * Checks and enforces a bounded progressive cooldown for distributed account-level failures.
 * Never imposes a permanent lockout.
 */
export async function checkProgressiveAccountCooldown(
  scope: string,
  normalizedIdentifier: string,
  store: DistributedSecurityStore = getSecurityStore()
): Promise<{ blocked: boolean; retryAfterSeconds: number }> {
  const cooldownKey = hashRateLimitIdentifier(`${scope}:cooldown`, normalizedIdentifier);
  const pttl = await store.getKeyPttl(cooldownKey);
  if (pttl > 0) {
    return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)) };
  }
  return { blocked: false, retryAfterSeconds: 0 };
}

/**
 * Increments a 15-minute account-level failure counter and triggers progressive bounded cooldowns
 * (15s -> 30s -> 60s -> 120s -> max 300s) once `softThreshold` is reached.
 */
export async function recordProgressiveAccountFailure(
  scope: string,
  normalizedIdentifier: string,
  softThreshold: number,
  windowSeconds: number,
  store: DistributedSecurityStore = getSecurityStore()
): Promise<{ count: number; cooldownTriggered: boolean; cooldownSeconds: number }> {
  const countKey = hashRateLimitIdentifier(`${scope}:acct-fail`, normalizedIdentifier);
  const { count } = await store.incrementFailureCounter(countKey, windowSeconds);
  if (count < softThreshold) {
    return { count, cooldownTriggered: false, cooldownSeconds: 0 };
  }
  const excessStep = Math.min(4, Math.max(0, count - softThreshold));
  const cooldownSeconds = Math.min(300, 15 * Math.pow(2, excessStep));
  const cooldownKey = hashRateLimitIdentifier(`${scope}:cooldown`, normalizedIdentifier);
  await store.setKeyPx(cooldownKey, '1', cooldownSeconds * 1000);
  return { count, cooldownTriggered: true, cooldownSeconds };
}

export async function clearProgressiveAccountFailures(
  scope: string,
  normalizedIdentifier: string,
  store: DistributedSecurityStore = getSecurityStore()
): Promise<void> {
  await Promise.all([
    store.delKey(hashRateLimitIdentifier(`${scope}:acct-fail`, normalizedIdentifier)),
    store.delKey(hashRateLimitIdentifier(`${scope}:cooldown`, normalizedIdentifier)),
  ]);
}

export async function revokeChallengeJti(
  jti: string,
  ttlSeconds = 900,
  store: DistributedSecurityStore = getSecurityStore()
): Promise<void> {
  const key = hashRateLimitIdentifier('2fa-jti-revoked', jti);
  await store.setKeyEx(key, '1', ttlSeconds);
}

export async function isChallengeJtiRevoked(
  jti: string,
  store: DistributedSecurityStore = getSecurityStore()
): Promise<boolean> {
  const key = hashRateLimitIdentifier('2fa-jti-revoked', jti);
  const val = await store.getKey(key);
  return val !== null;
}

/**
 * Deduplicated security rate-limit audit logger:
 * - Writes an immutable AuditEvent at most once per 5 minutes per scopeKey when a valid adminId is known.
 * - Never writes unbounded AuditEvent rows from unauthenticated traffic.
 */
export async function reportAuthSecurityEvent(params: {
  action: 'AUTH_RATE_LIMIT_TRIGGERED' | 'TWO_FACTOR_CHALLENGE_REVOKED';
  endpoint: string;
  dedupKey: string;
  adminId?: string | null;
  entityType?: string;
  entityId?: string;
  auditIp?: string;
  userAgent?: string | null;
  metadata?: Record<string, string | number | boolean>;
  store?: DistributedSecurityStore;
}): Promise<void> {
  const store = params.store || getSecurityStore();
  let shouldRecord = true;
  try {
    const lockKey = hashRateLimitIdentifier('audit-dedup', `${params.action}:${params.dedupKey}`);
    shouldRecord = await store.setKeyNxEx(lockKey, '1', 300);
  } catch {
    // Do not mask the primary rate-limit response if audit dedup fails
    shouldRecord = false;
  }

  if (!shouldRecord) return;

  console.warn(
    `[SECURITY-RATE-LIMIT] action=${params.action} endpoint=${params.endpoint}`
  );

  if (!params.adminId) {
    return;
  }

  try {
    await logAuditEvent({
      adminId: params.adminId,
      action: params.action,
      entityType: params.entityType || 'SecurityPolicy',
      entityId: params.entityId || params.adminId,
      newValues: {
        endpoint: params.endpoint,
        ...(params.metadata || {}),
      },
      ipAddress: params.auditIp || 'untrusted-client',
      userAgent: params.userAgent || null,
    });
  } catch {
    // Never leak internal DB error details or block rate-limit enforcement
  }
}

/**
 * Safely reads and parses a JSON request body within a strict UTF-8 byte ceiling
 * before expensive cryptographic or DB work runs.
 */
export async function readJsonBodyWithLimit<T = any>(
  req: NextRequest,
  maxBytes = 8192
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  const contentLengthHeader = req.headers?.get?.('content-length');
  if (contentLengthHeader) {
    const declaredLen = Number(contentLengthHeader);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Request payload exceeds allowed size limit.' },
          { status: 413, headers: NO_STORE_HEADERS }
        ),
      };
    }
  }

  try {
    if (typeof (req as any).text === 'function') {
      const rawText = await (req as any).text();
      if (typeof rawText !== 'string' || Buffer.byteLength(rawText, 'utf8') > maxBytes) {
        return {
          ok: false,
          response: NextResponse.json(
            { error: 'Request payload exceeds allowed size limit.' },
            { status: 413, headers: NO_STORE_HEADERS }
          ),
        };
      }
      if (!rawText.trim()) {
        return {
          ok: false,
          response: NextResponse.json(
            { error: 'Invalid request payload.' },
            { status: 400, headers: NO_STORE_HEADERS }
          ),
        };
      }
      return { ok: true, data: JSON.parse(rawText) as T };
    }

    // Fallback for lightweight unit-test request mocks providing only req.json()
    const parsed = await req.json();
    const serialized = JSON.stringify(parsed ?? {});
    if (Buffer.byteLength(serialized, 'utf8') > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Request payload exceeds allowed size limit.' },
          { status: 413, headers: NO_STORE_HEADERS }
        ),
      };
    }
    return { ok: true, data: parsed as T };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Invalid request payload.' },
        { status: 400, headers: NO_STORE_HEADERS }
      ),
    };
  }
}
