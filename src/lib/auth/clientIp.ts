import crypto from 'crypto';
import net from 'net';
import { NextRequest } from 'next/server';

export type TrustedProxyMode = 'direct' | 'trusted-proxy-hops' | 'platform-header';

const ALLOWED_PLATFORM_HEADERS = new Set([
  'cf-connecting-ip',
  'x-vercel-forwarded-for',
  'fly-client-ip',
  'x-real-ip',
]);

export interface ClientIpResolution {
  /** Validated canonical client IP, or null when a trustworthy IP cannot be determined. */
  ip: string | null;
  /** True when the IP came from a trustworthy source for the configured topology. */
  trusted: boolean;
  /** Diagnostic label (never includes spoofed headers). */
  source: string;
  /** Safe normalized identifier for rate-limit buckets (opaque when untrusted). */
  bucketId: string;
  /** Safe IP string for AuditEvent storage. */
  auditIp: string;
}

/**
 * Normalizes an IPv4/IPv6 literal (strips brackets/ports and unwraps IPv4-mapped IPv6).
 * Returns null if the candidate is not a syntactically valid IP address.
 */
export function normalizeIpAddress(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let candidate = raw.trim();
  if (!candidate || candidate.length > 64) return null;

  // Strip IPv6 brackets and optional port: [::1]:3000 -> ::1
  if (candidate.startsWith('[')) {
    const closeIdx = candidate.indexOf(']');
    if (closeIdx <= 1) return null;
    candidate = candidate.slice(1, closeIdx);
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    // Strip IPv4 port: 127.0.0.1:54321 -> 127.0.0.1
    candidate = candidate.slice(0, candidate.lastIndexOf(':'));
  }

  // Strip IPv6 zone ID if present (e.g., fe80::1%lo0)
  const zoneIdx = candidate.indexOf('%');
  if (zoneIdx > 0) {
    candidate = candidate.slice(0, zoneIdx);
  }

  const lower = candidate.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    const mappedV4 = lower.slice('::ffff:'.length);
    if (net.isIPv4(mappedV4)) {
      return mappedV4;
    }
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 0) return null;
  return lower;
}

function getConfiguredProxyMode(): TrustedProxyMode {
  const mode = (process.env.TRUSTED_PROXY_MODE || 'direct').trim().toLowerCase();
  if (mode === 'trusted-proxy-hops' || mode === 'platform-header') {
    return mode;
  }
  return 'direct';
}

function hashIpBucket(canonicalIp: string): string {
  const digest = crypto.createHash('sha256').update(`ip:${canonicalIp}`, 'utf8').digest('hex');
  return `ip_${digest.slice(0, 32)}`;
}

/**
 * Extracts the client IP conservatively without blindly trusting client-controlled headers.
 *
 * Modes via environment variables:
 * - TRUSTED_PROXY_MODE="direct" (default): ignores X-Forwarded-For and all proxy headers.
 *   Uses req.ip if present; in non-production falls back to 127.0.0.1 for local Node dev.
 *   In production without a valid req.ip, fails safely into a shared untrusted bucket.
 * - TRUSTED_PROXY_MODE="trusted-proxy-hops" + TRUSTED_PROXY_COUNT=<N>:
 *   Reads the Nth IP from the right of X-Forwarded-For (appended by trusted proxies).
 * - TRUSTED_PROXY_MODE="platform-header" + TRUSTED_PROXY_HEADER=<allowlisted-header>:
 *   Reads a single platform-overwritten IP header (e.g. cf-connecting-ip, x-vercel-forwarded-for).
 */
export function resolveClientIp(req: Pick<NextRequest, 'headers'> & { ip?: string }): ClientIpResolution {
  const mode = getConfiguredProxyMode();
  const isProd = process.env.NODE_ENV === 'production';

  if (mode === 'trusted-proxy-hops') {
    const countRaw = Number(process.env.TRUSTED_PROXY_COUNT || '');
    const hopCount = Number.isInteger(countRaw) && countRaw >= 1 && countRaw <= 10 ? countRaw : 0;
    const xff = req.headers?.get('x-forwarded-for');

    if (hopCount > 0 && typeof xff === 'string' && xff.trim()) {
      const parts = xff.split(',').map((p) => normalizeIpAddress(p));
      if (parts.length >= hopCount && parts.every((p) => p !== null)) {
        const selected = parts[parts.length - hopCount] as string;
        return {
          ip: selected,
          trusted: true,
          source: `trusted-proxy-hops:${hopCount}`,
          bucketId: hashIpBucket(selected),
          auditIp: selected,
        };
      }
    }

    const reqIp = normalizeIpAddress(req.ip);
    if (reqIp) {
      return {
        ip: reqIp,
        trusted: true,
        source: 'req.ip-fallback',
        bucketId: hashIpBucket(reqIp),
        auditIp: reqIp,
      };
    }

    return {
      ip: null,
      trusted: false,
      source: 'untrusted-proxy-hops-header',
      bucketId: 'ip_untrusted_fallback',
      auditIp: 'untrusted-client',
    };
  }

  if (mode === 'platform-header') {
    const headerName = (process.env.TRUSTED_PROXY_HEADER || '').trim().toLowerCase();
    if (ALLOWED_PLATFORM_HEADERS.has(headerName)) {
      const rawHeader = req.headers?.get(headerName);
      // Reject ambiguous multi-value headers on single-IP platform headers
      if (typeof rawHeader === 'string' && !rawHeader.includes(',')) {
        const parsed = normalizeIpAddress(rawHeader);
        if (parsed) {
          return {
            ip: parsed,
            trusted: true,
            source: `platform-header:${headerName}`,
            bucketId: hashIpBucket(parsed),
            auditIp: parsed,
          };
        }
      }
    }

    return {
      ip: null,
      trusted: false,
      source: 'untrusted-platform-header',
      bucketId: 'ip_untrusted_fallback',
      auditIp: 'untrusted-client',
    };
  }

  // Default: "direct" mode — strictly ignore X-Forwarded-For and client-controlled proxy headers
  const socketIp = normalizeIpAddress(req.ip);
  if (socketIp) {
    return {
      ip: socketIp,
      trusted: true,
      source: 'direct-req-ip',
      bucketId: hashIpBucket(socketIp),
      auditIp: socketIp,
    };
  }

  if (!isProd) {
    return {
      ip: '127.0.0.1',
      trusted: true,
      source: 'local-dev-direct-node',
      bucketId: hashIpBucket('127.0.0.1'),
      auditIp: '127.0.0.1',
    };
  }

  // Production without trusted proxy config or req.ip -> fail safely without trusting XFF
  return {
    ip: null,
    trusted: false,
    source: 'untrusted-no-proxy-config',
    bucketId: 'ip_untrusted_fallback',
    auditIp: 'untrusted-client',
  };
}
