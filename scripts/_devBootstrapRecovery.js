const crypto = require('crypto');
const { validateDatabaseScriptSafety } = require('./_dbGuard');

const BOOTSTRAP_PURPOSE = 'DEV_SUPER_ADMIN_2FA_BOOTSTRAP_RESET';
const BOOTSTRAP_AUDIT_ACTION = 'DEV_SUPER_ADMIN_BOOTSTRAP_2FA_RESET';
const MAX_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes max window
const MIN_AUTH_SECRET_LENGTH = 32;

class DevBootstrapError extends Error {
  constructor(reason, code = 'DEV_BOOTSTRAP_BLOCKED') {
    super(reason);
    this.name = 'DevBootstrapError';
    this.code = code;
  }
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function validateAuthSecret(secret, env = {}) {
  if (typeof secret !== 'string' || secret.trim().length < MIN_AUTH_SECRET_LENGTH) {
    throw new DevBootstrapError(
      `Blocked: DEV_BOOTSTRAP_AUTH_SECRET must be supplied with at least ${MIN_AUTH_SECRET_LENGTH} characters.`,
      secret ? 'INVALID_BOOTSTRAP_SECRET' : 'MISSING_BOOTSTRAP_SECRET'
    );
  }
  const clean = secret.trim();
  if (
    (env.NEXTAUTH_SECRET && clean === String(env.NEXTAUTH_SECRET).trim()) ||
    (env.ADMIN_2FA_ENCRYPTION_KEY && clean === String(env.ADMIN_2FA_ENCRYPTION_KEY).trim())
  ) {
    throw new DevBootstrapError(
      'Blocked: DEV_BOOTSTRAP_AUTH_SECRET must be independent from NEXTAUTH_SECRET and ADMIN_2FA_ENCRYPTION_KEY.',
      'NON_INDEPENDENT_BOOTSTRAP_SECRET'
    );
  }
  return clean;
}

/**
 * Signs an operator-supplied, short-lived, single-use DEV bootstrap authorization token.
 */
function createBootstrapAuthorizationToken({
  secret,
  targetEmail,
  actorId,
  actorRole = 'DEV_OPERATOR',
  dbTarget = 'neon-dev',
  ttlMs = 15 * 60 * 1000,
  nowMs = Date.now(),
  nonce = crypto.randomBytes(16).toString('hex'),
}) {
  const cleanSecret = validateAuthSecret(secret);
  const payload = {
    purpose: BOOTSTRAP_PURPOSE,
    nonce,
    targetEmail: String(targetEmail || '').toLowerCase().trim(),
    actorId: String(actorId || '').trim(),
    actorRole: String(actorRole || '').trim(),
    dbTarget,
    issuedAt: nowMs,
    expiresAt: nowMs + ttlMs,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigHex = crypto.createHmac('sha256', cleanSecret).update(payloadB64, 'utf8').digest('hex');
  return `${payloadB64}.${sigHex}`;
}

/**
 * Verifies cryptographic integrity, scope, expiry, actor, and target binding of a bootstrap token.
 */
function verifyBootstrapAuthorizationToken({
  token,
  secret,
  expectedTargetEmail,
  expectedActorId,
  env = {},
  nowMs = Date.now(),
}) {
  const cleanSecret = validateAuthSecret(secret, env);

  if (typeof token !== 'string' || !token.trim()) {
    throw new DevBootstrapError(
      'Blocked: Missing single-use bootstrap authorization token.',
      'MISSING_BOOTSTRAP_TOKEN'
    );
  }

  const parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !/^[0-9a-f]{64}$/i.test(parts[1])) {
    throw new DevBootstrapError(
      'Blocked: Malformed bootstrap authorization token.',
      'INVALID_BOOTSTRAP_TOKEN'
    );
  }

  const [payloadB64, sigHex] = parts;
  const expectedSigHex = crypto
    .createHmac('sha256', cleanSecret)
    .update(payloadB64, 'utf8')
    .digest('hex');

  const providedBuf = Buffer.from(sigHex.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expectedSigHex.toLowerCase(), 'hex');
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    throw new DevBootstrapError(
      'Blocked: Invalid bootstrap authorization signature.',
      'INVALID_BOOTSTRAP_TOKEN'
    );
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    throw new DevBootstrapError(
      'Blocked: Bootstrap authorization payload cannot be parsed.',
      'INVALID_BOOTSTRAP_TOKEN'
    );
  }

  if (!payload || typeof payload !== 'object') {
    throw new DevBootstrapError('Blocked: Invalid authorization payload.', 'INVALID_BOOTSTRAP_TOKEN');
  }

  if (payload.purpose !== BOOTSTRAP_PURPOSE) {
    throw new DevBootstrapError('Blocked: Invalid bootstrap authorization purpose.', 'INVALID_BOOTSTRAP_TOKEN');
  }

  if (payload.dbTarget !== 'neon-dev') {
    throw new DevBootstrapError(
      'Blocked: Bootstrap authorization is not scoped strictly to neon-dev.',
      'INVALID_BOOTSTRAP_SCOPE'
    );
  }

  if (payload.actorRole !== 'DEV_OPERATOR' || !payload.actorId || typeof payload.actorId !== 'string') {
    throw new DevBootstrapError(
      'Blocked: Bootstrap authorization actor role or identifier is unauthorized.',
      'UNAUTHORIZED_BOOTSTRAP_ACTOR'
    );
  }

  if (!expectedActorId || payload.actorId.trim() !== String(expectedActorId).trim()) {
    throw new DevBootstrapError(
      'Blocked: Operator actor identifier does not match authorized bootstrap actor.',
      'UNAUTHORIZED_BOOTSTRAP_ACTOR'
    );
  }

  if (!payload.nonce || typeof payload.nonce !== 'string' || payload.nonce.length < 16) {
    throw new DevBootstrapError('Blocked: Missing or weak authorization nonce.', 'INVALID_BOOTSTRAP_TOKEN');
  }

  if (
    typeof payload.issuedAt !== 'number' ||
    typeof payload.expiresAt !== 'number' ||
    payload.expiresAt <= payload.issuedAt ||
    payload.expiresAt - payload.issuedAt > MAX_TOKEN_TTL_MS
  ) {
    throw new DevBootstrapError('Blocked: Invalid authorization expiry window.', 'INVALID_BOOTSTRAP_TOKEN');
  }

  if (nowMs > payload.expiresAt) {
    throw new DevBootstrapError(
      'Blocked: Bootstrap authorization token has expired.',
      'BOOTSTRAP_TOKEN_EXPIRED'
    );
  }

  const normalizedExpectedTarget = String(expectedTargetEmail || '').toLowerCase().trim();
  const normalizedTokenTarget = String(payload.targetEmail || '').toLowerCase().trim();
  if (!normalizedExpectedTarget || normalizedTokenTarget !== normalizedExpectedTarget) {
    throw new DevBootstrapError(
      'Blocked: Authorization target does not match the designated administrator account.',
      'BOOTSTRAP_TARGET_MISMATCH'
    );
  }

  return {
    actorId: payload.actorId.trim(),
    actorRole: payload.actorRole,
    targetEmail: normalizedTokenTarget,
    nonce: payload.nonce,
    nonceDigest: sha256Hex(payload.nonce),
  };
}

function getArgValue(argv, prefix) {
  const hit = argv.find((a) => typeof a === 'string' && a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : '';
}

/**
 * Validates environment, target, CLI approvals, and authorization BEFORE any DB call,
 * then executes the single-use atomic 2FA bootstrap reset on the designated DEV SUPER_ADMIN.
 */
async function executeDevSuperAdminBootstrapReset({
  db,
  env = process.env,
  argv = [],
  nowMs = Date.now(),
}) {
  // 1. Hosting & production runtime blocks (fail closed unconditionally)
  if (
    String(env.VERCEL || '').trim() === '1' ||
    String(env.VERCEL_ENV || '').trim().toLowerCase() === 'production' ||
    String(env.NODE_ENV || '').trim().toLowerCase() === 'production'
  ) {
    throw new DevBootstrapError(
      'Blocked: DEV bootstrap recovery is strictly forbidden in production/hosted environments.',
      'PROD_ENV_BLOCKED'
    );
  }

  // 2. Database target safety guard (blocks ep-dry-king-, unknown hosts, SQLite, missing flags)
  const dbSafety = validateDatabaseScriptSafety({
    mode: 'mutate',
    scriptName: 'scripts/dev-bootstrap-super-admin-reset.js',
    argv,
    env,
  });

  if (dbSafety.targetKind !== 'neon-dev') {
    throw new DevBootstrapError(
      `Blocked: DEV bootstrap recovery requires Neon DEV target (got ${dbSafety.targetKind}).`,
      'UNAPPROVED_BOOTSTRAP_DB_TARGET'
    );
  }

  // 3. Explicit bootstrap approval CLI flag
  if (!argv.includes('--confirm-dev-bootstrap-reset')) {
    throw new DevBootstrapError(
      'Blocked: Explicit --confirm-dev-bootstrap-reset operator approval flag is required.',
      'MISSING_BOOTSTRAP_APPROVAL_FLAG'
    );
  }

  // 4. Designated target & operator inputs
  const targetEmail = (getArgValue(argv, '--target-email=') || env.DEV_BOOTSTRAP_TARGET_EMAIL || '')
    .toLowerCase()
    .trim();
  if (!targetEmail || targetEmail.includes('*') || targetEmail.includes(',')) {
    throw new DevBootstrapError(
      'Blocked: A single unambiguous target administrator email must be supplied.',
      'INVALID_TARGET_SELECTION'
    );
  }

  const operatorId = (getArgValue(argv, '--operator=') || env.DEV_BOOTSTRAP_OPERATOR_ID || '').trim();
  if (!operatorId) {
    throw new DevBootstrapError(
      'Blocked: Approved operator identifier is required.',
      'UNAUTHORIZED_BOOTSTRAP_ACTOR'
    );
  }

  const authToken = getArgValue(argv, '--auth-token=') || env.DEV_BOOTSTRAP_AUTH_TOKEN || '';
  const authSecret = env.DEV_BOOTSTRAP_AUTH_SECRET || '';

  const verifiedAuth = verifyBootstrapAuthorizationToken({
    token: authToken,
    secret: authSecret,
    expectedTargetEmail: targetEmail,
    expectedActorId: operatorId,
    env,
    nowMs,
  });

  if (!db || typeof db.$transaction !== 'function') {
    throw new DevBootstrapError('Database client unavailable for bootstrap transaction.', 'DB_UNAVAILABLE');
  }

  // 5. Atomic DB verification, replay prevention, scoped reset, and audit event
  return db.$transaction(async (tx) => {
    const matches = await tx.user.findMany({
      where: { email: verifiedAuth.targetEmail },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        deletedAt: true,
        twoFactorEnabled: true,
        twoFactorSecret: true,
        recoveryCodes: true,
      },
    });

    if (!matches || matches.length === 0) {
      throw new DevBootstrapError('Blocked: Designated administrator account not found.', 'TARGET_NOT_FOUND');
    }
    if (matches.length > 1) {
      throw new DevBootstrapError('Blocked: Ambiguous administrator target matched multiple records.', 'AMBIGUOUS_TARGET');
    }

    const target = matches[0];

    if (target.deletedAt !== null) {
      throw new DevBootstrapError('Blocked: Cannot bootstrap reset a soft-deleted account.', 'DELETED_TARGET');
    }
    if (!target.isActive) {
      throw new DevBootstrapError('Blocked: Cannot bootstrap reset an inactive account.', 'INACTIVE_TARGET');
    }
    if (target.role !== 'SUPER_ADMIN') {
      throw new DevBootstrapError(
        'Blocked: DEV bootstrap recovery is strictly restricted to SUPER_ADMIN accounts.',
        'INVALID_TARGET_ROLE'
      );
    }

    // Enforce strict single-use and replay prevention via immutable AuditEvent ledger
    const existingBootstrapAudits = await tx.auditEvent.findMany({
      where: { action: BOOTSTRAP_AUDIT_ACTION },
      select: { id: true, entityId: true, newValues: true },
    });

    for (const evt of existingBootstrapAudits) {
      const evtNonceDigest = evt?.newValues && typeof evt.newValues === 'object' ? evt.newValues.nonceDigest : null;
      if (evtNonceDigest === verifiedAuth.nonceDigest) {
        throw new DevBootstrapError(
          'Blocked: Bootstrap authorization token replay detected.',
          'BOOTSTRAP_TOKEN_REPLAYED'
        );
      }
      if (evt.entityId === target.id) {
        throw new DevBootstrapError(
          'Blocked: One-time bootstrap recovery has already been consumed for this account.',
          'BOOTSTRAP_ALREADY_CONSUMED'
        );
      }
    }

    if (typeof target.twoFactorSecret === 'string' && target.twoFactorSecret.startsWith('enc:v1:')) {
      throw new DevBootstrapError(
        'Blocked: Target account already holds an encrypted enc:v1 2FA secret; bootstrap is unnecessary.',
        'ENCRYPTED_2FA_ALREADY_ACTIVE'
      );
    }

    if (!target.twoFactorEnabled) {
      throw new DevBootstrapError(
        'Blocked: Target account 2FA is already disabled; proceed directly to /admin/login for setup.',
        'TARGET_2FA_ALREADY_DISABLED'
      );
    }

    const updated = await tx.user.updateMany({
      where: {
        id: target.id,
        role: 'SUPER_ADMIN',
        isActive: true,
        deletedAt: null,
        twoFactorEnabled: true,
        twoFactorSecret: target.twoFactorSecret,
      },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        recoveryCodes: [],
      },
    });

    if (updated.count !== 1) {
      throw new DevBootstrapError(
        'Blocked: Concurrent modification detected while applying bootstrap reset.',
        'BOOTSTRAP_CONFLICT'
      );
    }

    const auditEvt = await tx.auditEvent.create({
      data: {
        adminId: target.id,
        action: BOOTSTRAP_AUDIT_ACTION,
        entityType: 'User',
        entityId: target.id,
        oldValues: {
          twoFactorEnabled: target.twoFactorEnabled,
          hadRecoveryCodes: Array.isArray(target.recoveryCodes) && target.recoveryCodes.length > 0,
          legacyPlaintextSecretDetected: Boolean(
            target.twoFactorSecret && !target.twoFactorSecret.startsWith('enc:v1:')
          ),
        },
        newValues: {
          bootstrapMode: 'DEV_ONE_TIME_OPERATOR_RECOVERY',
          operatorId: verifiedAuth.actorId,
          operatorRole: verifiedAuth.actorRole,
          nonceDigest: verifiedAuth.nonceDigest,
          twoFactorEnabled: false,
          twoFactorSecretCleared: true,
          recoveryCodesInvalidated: true,
        },
        ipAddress: 'local-operator-cli',
        userAgent: 'scripts/dev-bootstrap-super-admin-reset.js',
      },
    });

    return {
      success: true,
      redactedDbTarget: dbSafety.redactedEndpoint,
      target: {
        id: target.id,
        email: target.email,
        name: target.name,
        role: target.role,
        twoFactorEnabled: false,
      },
      auditEventId: auditEvt.id,
      nonceDigest: verifiedAuth.nonceDigest,
    };
  });
}

module.exports = {
  BOOTSTRAP_PURPOSE,
  BOOTSTRAP_AUDIT_ACTION,
  MAX_TOKEN_TTL_MS,
  MIN_AUTH_SECRET_LENGTH,
  DevBootstrapError,
  createBootstrapAuthorizationToken,
  verifyBootstrapAuthorizationToken,
  executeDevSuperAdminBootstrapReset,
};
