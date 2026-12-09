const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { validateDatabaseScriptSafety } = require('./_dbGuard');
const {
  validateProvisionedAdminPassword,
  BCRYPT_HASH_COST,
} = require('./_seedAdminProvisioning');

const PASSWORD_RECOVERY_PURPOSE = 'DEV_SUPER_ADMIN_PASSWORD_RECOVERY';
const PASSWORD_RECOVERY_AUDIT_ACTION = 'DEV_SUPER_ADMIN_PASSWORD_RECOVERY_RESET';
const EXPECTED_TARGET_UUID = 'bcb48785-c4a6-48e3-b3bc-51821d0ea5e9';
const EXPECTED_TARGET_EMAIL = 'admin@mkai2techacademy.com';
const EXPECTED_TARGET_ROLE = 'SUPER_ADMIN';
const MAX_TOKEN_TTL_MS = 30 * 60 * 1000;
const MIN_AUTH_SECRET_LENGTH = 32;

class DevPasswordRecoveryError extends Error {
  constructor(reason, code = 'DEV_PASSWORD_RECOVERY_BLOCKED') {
    super(reason);
    this.name = 'DevPasswordRecoveryError';
    this.code = code;
  }
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function validateAuthSecret(secret, env = {}) {
  if (typeof secret !== 'string' || secret.trim().length < MIN_AUTH_SECRET_LENGTH) {
    throw new DevPasswordRecoveryError(
      `Blocked: DEV_BOOTSTRAP_AUTH_SECRET must be supplied with at least ${MIN_AUTH_SECRET_LENGTH} characters.`,
      secret ? 'INVALID_AUTH_SECRET' : 'MISSING_AUTH_SECRET'
    );
  }
  const clean = secret.trim();
  if (
    (env.NEXTAUTH_SECRET && clean === String(env.NEXTAUTH_SECRET).trim()) ||
    (env.ADMIN_2FA_ENCRYPTION_KEY && clean === String(env.ADMIN_2FA_ENCRYPTION_KEY).trim())
  ) {
    throw new DevPasswordRecoveryError(
      'Blocked: DEV_BOOTSTRAP_AUTH_SECRET must be independent from NEXTAUTH_SECRET and ADMIN_2FA_ENCRYPTION_KEY.',
      'NON_INDEPENDENT_AUTH_SECRET'
    );
  }
  return clean;
}

/**
 * Signs a short-lived, single-use DEV Super Admin password-recovery token.
 */
function createPasswordRecoveryToken({
  secret,
  targetEmail = EXPECTED_TARGET_EMAIL,
  targetId = EXPECTED_TARGET_UUID,
  actorId,
  actorRole = 'DEV_OPERATOR',
  dbTarget = 'neon-dev',
  ttlMs = 15 * 60 * 1000,
  nowMs = Date.now(),
  nonce = crypto.randomBytes(16).toString('hex'),
}) {
  const cleanSecret = validateAuthSecret(secret);
  const payload = {
    purpose: PASSWORD_RECOVERY_PURPOSE,
    nonce,
    targetId: String(targetId || '').trim(),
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
 * Verifies integrity, scope, expiry, actor, target UUID, and target email of a recovery token.
 */
function verifyPasswordRecoveryToken({
  token,
  secret,
  expectedTargetEmail,
  expectedTargetId,
  expectedActorId,
  env = {},
  nowMs = Date.now(),
}) {
  const cleanSecret = validateAuthSecret(secret, env);

  if (typeof token !== 'string' || !token.trim()) {
    throw new DevPasswordRecoveryError(
      'Blocked: Missing single-use password-recovery authorization token.',
      'MISSING_AUTH_TOKEN'
    );
  }

  const parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !/^[0-9a-f]{64}$/i.test(parts[1])) {
    throw new DevPasswordRecoveryError(
      'Blocked: Malformed password-recovery authorization token.',
      'INVALID_AUTH_TOKEN'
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
    throw new DevPasswordRecoveryError(
      'Blocked: Invalid password-recovery authorization signature.',
      'INVALID_AUTH_TOKEN'
    );
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    throw new DevPasswordRecoveryError(
      'Blocked: Password-recovery authorization payload cannot be parsed.',
      'INVALID_AUTH_TOKEN'
    );
  }

  if (!payload || typeof payload !== 'object' || payload.purpose !== PASSWORD_RECOVERY_PURPOSE) {
    throw new DevPasswordRecoveryError(
      'Blocked: Invalid password-recovery authorization purpose.',
      'INVALID_AUTH_TOKEN'
    );
  }

  if (payload.dbTarget !== 'neon-dev') {
    throw new DevPasswordRecoveryError(
      'Blocked: Authorization token is not scoped strictly to neon-dev.',
      'INVALID_AUTH_SCOPE'
    );
  }

  if (payload.actorRole !== 'DEV_OPERATOR' || !payload.actorId || typeof payload.actorId !== 'string') {
    throw new DevPasswordRecoveryError(
      'Blocked: Unauthorized password-recovery actor.',
      'UNAUTHORIZED_OPERATOR'
    );
  }

  if (!expectedActorId || payload.actorId.trim() !== String(expectedActorId).trim()) {
    throw new DevPasswordRecoveryError(
      'Blocked: Operator identifier does not match authorized actor.',
      'UNAUTHORIZED_OPERATOR'
    );
  }

  if (!payload.nonce || typeof payload.nonce !== 'string' || payload.nonce.length < 16) {
    throw new DevPasswordRecoveryError('Blocked: Missing or weak authorization nonce.', 'INVALID_AUTH_TOKEN');
  }

  if (
    typeof payload.issuedAt !== 'number' ||
    typeof payload.expiresAt !== 'number' ||
    payload.expiresAt <= payload.issuedAt ||
    payload.expiresAt - payload.issuedAt > MAX_TOKEN_TTL_MS
  ) {
    throw new DevPasswordRecoveryError('Blocked: Invalid authorization expiry window.', 'INVALID_AUTH_TOKEN');
  }

  if (nowMs > payload.expiresAt) {
    throw new DevPasswordRecoveryError(
      'Blocked: Password-recovery authorization token has expired.',
      'AUTH_TOKEN_EXPIRED'
    );
  }

  const normalizedExpectedEmail = String(expectedTargetEmail || '').toLowerCase().trim();
  const normalizedTokenEmail = String(payload.targetEmail || '').toLowerCase().trim();
  if (!normalizedExpectedEmail || normalizedTokenEmail !== normalizedExpectedEmail) {
    throw new DevPasswordRecoveryError(
      'Blocked: Token target email does not match designated account.',
      'TARGET_EMAIL_MISMATCH'
    );
  }

  const normalizedExpectedId = String(expectedTargetId || '').trim();
  const normalizedTokenId = String(payload.targetId || '').trim();
  if (!normalizedExpectedId || normalizedTokenId !== normalizedExpectedId) {
    throw new DevPasswordRecoveryError(
      'Blocked: Token target UUID does not match designated account.',
      'TARGET_UUID_MISMATCH'
    );
  }

  return {
    actorId: payload.actorId.trim(),
    actorRole: payload.actorRole,
    targetEmail: normalizedTokenEmail,
    targetId: normalizedTokenId,
    nonce: payload.nonce,
    nonceDigest: sha256Hex(payload.nonce),
  };
}

function getArgValue(argv, prefix) {
  const hit = argv.find((a) => typeof a === 'string' && a.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : '';
}

/**
 * Reads a password from terminal input while masking characters cleanly.
 */
function readMaskedInput(promptLabel, { stdin = process.stdin, stdout = process.stdout } = {}) {
  return new Promise((resolve, reject) => {
    stdout.write(promptLabel);

    const canUseRaw = Boolean(stdin.isTTY && typeof stdin.setRawMode === 'function');
    let value = '';
    let settled = false;

    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      stdin.removeListener('data', onData);
      stdin.removeListener('end', onEnd);
      stdin.removeListener('error', onErr);
      if (canUseRaw) {
        try {
          stdin.setRawMode(false);
        } catch {
          // ignore cleanup failure
        }
      }
      if (typeof stdin.pause === 'function') stdin.pause();
      if (err) reject(err);
      else resolve(val);
    };

    const onEnd = () => finish(null, value);
    const onErr = (err) => finish(err);

    const onData = (chunk) => {
      const str = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
      for (const ch of str) {
        if (ch === '\r' || ch === '\n') {
          if (canUseRaw) stdout.write('\n');
          finish(null, value);
          return;
        }
        if (ch === '\u0003') {
          stdout.write('\n');
          finish(new DevPasswordRecoveryError('Aborted by operator.', 'OPERATOR_ABORTED'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            if (canUseRaw) stdout.write('\b \b');
          }
          continue;
        }
        value += ch;
        if (canUseRaw) stdout.write('*');
      }
    };

    if (canUseRaw) stdin.setRawMode(true);
    if (typeof stdin.resume === 'function') stdin.resume();
    if (typeof stdin.setEncoding === 'function') stdin.setEncoding('utf8');
    stdin.on('data', onData);
    stdin.on('end', onEnd);
    stdin.on('error', onErr);
  });
}

/**
 * Validates all environment/CLI/authorization gates BEFORE requesting password or initializing DB.
 */
function validatePreExecutionGuards({ env = process.env, argv = [], nowMs = Date.now() }) {
  if (
    String(env.VERCEL || '').trim() === '1' ||
    String(env.VERCEL_ENV || '').trim().toLowerCase() === 'production' ||
    String(env.NODE_ENV || '').trim().toLowerCase() === 'production'
  ) {
    throw new DevPasswordRecoveryError(
      'Blocked: DEV Super Admin password recovery is strictly forbidden in production/hosted environments.',
      'PROD_ENV_BLOCKED'
    );
  }

  // Reject passing plaintext password directly via CLI args
  if (argv.some((a) => typeof a === 'string' && /^--(new-)?password(=|$)/i.test(a))) {
    throw new DevPasswordRecoveryError(
      'Blocked: Passing passwords via CLI arguments is prohibited. Use masked terminal prompt.',
      'INSECURE_CLI_PASSWORD_ARG'
    );
  }

  const dbSafety = validateDatabaseScriptSafety({
    mode: 'mutate',
    scriptName: 'scripts/dev-bootstrap-super-admin-password-reset.js',
    argv,
    env,
  });

  if (dbSafety.targetKind !== 'neon-dev') {
    throw new DevPasswordRecoveryError(
      `Blocked: DEV password recovery requires Neon DEV target (got ${dbSafety.targetKind}).`,
      'UNAPPROVED_PASSWORD_RECOVERY_DB_TARGET'
    );
  }

  if (!argv.includes('--confirm-dev-password-reset')) {
    throw new DevPasswordRecoveryError(
      'Blocked: Explicit --confirm-dev-password-reset flag is required.',
      'MISSING_PASSWORD_RESET_APPROVAL_FLAG'
    );
  }

  const targetEmail = (getArgValue(argv, '--target-email=') || '').toLowerCase().trim();
  if (targetEmail !== EXPECTED_TARGET_EMAIL) {
    throw new DevPasswordRecoveryError(
      `Blocked: Password recovery target email must explicitly match designated account ${EXPECTED_TARGET_EMAIL}.`,
      'TARGET_EMAIL_MISMATCH'
    );
  }

  const targetId = getArgValue(argv, '--target-id=').trim();
  if (targetId !== EXPECTED_TARGET_UUID) {
    throw new DevPasswordRecoveryError(
      'Blocked: Password recovery target UUID does not match designated Super Admin.',
      'TARGET_UUID_MISMATCH'
    );
  }

  const operatorId = getArgValue(argv, '--operator=').trim();
  if (!operatorId) {
    throw new DevPasswordRecoveryError(
      'Blocked: Explicit --operator identifier is required.',
      'UNAUTHORIZED_OPERATOR'
    );
  }

  const authToken = getArgValue(argv, '--auth-token=') || env.DEV_BOOTSTRAP_AUTH_TOKEN || '';
  const authSecret = env.DEV_BOOTSTRAP_AUTH_SECRET || '';

  const verifiedAuth = verifyPasswordRecoveryToken({
    token: authToken,
    secret: authSecret,
    expectedTargetEmail: targetEmail,
    expectedTargetId: targetId,
    expectedActorId: operatorId,
    env,
    nowMs,
  });

  return { dbSafety, verifiedAuth };
}

/**
 * Executes controlled atomic password recovery for the designated Neon DEV Super Admin.
 */
async function executeDevSuperAdminPasswordRecovery({
  db,
  env = process.env,
  argv = [],
  nowMs = Date.now(),
  promptPasswords,
}) {
  const { dbSafety, verifiedAuth } = validatePreExecutionGuards({ env, argv, nowMs });

  const { newPassword, confirmPassword } = await promptPasswords();
  if (newPassword !== confirmPassword) {
    throw new DevPasswordRecoveryError(
      'Blocked: New password and confirmation do not match.',
      'PASSWORD_CONFIRMATION_MISMATCH'
    );
  }

  try {
    validateProvisionedAdminPassword(newPassword, 'NEW_SUPER_ADMIN_PASSWORD');
  } catch (err) {
    throw new DevPasswordRecoveryError(
      err instanceof Error ? err.message : 'Blocked: Replacement password violates policy.',
      'INVALID_PASSWORD_POLICY'
    );
  }

  if (!db || typeof db.$transaction !== 'function') {
    throw new DevPasswordRecoveryError('Database client unavailable.', 'DB_UNAVAILABLE');
  }

  const newPasswordHash = await bcrypt.hash(newPassword, BCRYPT_HASH_COST);

  return db.$transaction(async (tx) => {
    const matches = await tx.user.findMany({
      where: { email: verifiedAuth.targetEmail },
      include: { adminProfile: true },
    });

    if (!matches || matches.length === 0) {
      throw new DevPasswordRecoveryError('Blocked: Designated Super Admin account not found.', 'TARGET_NOT_FOUND');
    }
    if (matches.length > 1) {
      throw new DevPasswordRecoveryError('Blocked: Ambiguous target email matched multiple rows.', 'AMBIGUOUS_TARGET');
    }

    const target = matches[0];
    if (target.id !== EXPECTED_TARGET_UUID) {
      throw new DevPasswordRecoveryError('Blocked: Target UUID mismatch in database.', 'TARGET_UUID_MISMATCH');
    }
    if (target.deletedAt !== null) {
      throw new DevPasswordRecoveryError('Blocked: Soft-deleted account cannot be recovered.', 'DELETED_TARGET');
    }
    if (!target.isActive) {
      throw new DevPasswordRecoveryError('Blocked: Inactive account cannot be recovered.', 'INACTIVE_TARGET');
    }
    if (target.role !== EXPECTED_TARGET_ROLE) {
      throw new DevPasswordRecoveryError(
        'Blocked: DEV password recovery is strictly restricted to SUPER_ADMIN.',
        'INVALID_TARGET_ROLE'
      );
    }
    if (!target.adminProfile) {
      throw new DevPasswordRecoveryError('Blocked: Super Admin profile record is missing.', 'MISSING_ADMIN_PROFILE');
    }

    // Replay prevention via immutable AuditEvent ledger
    const existingEvents = await tx.auditEvent.findMany({
      where: { action: PASSWORD_RECOVERY_AUDIT_ACTION },
      select: { id: true, entityId: true, newValues: true },
    });

    for (const evt of existingEvents) {
      const evtNonceDigest =
        evt?.newValues && typeof evt.newValues === 'object' ? evt.newValues.nonceDigest : null;
      if (evtNonceDigest === verifiedAuth.nonceDigest) {
        throw new DevPasswordRecoveryError(
          'Blocked: Password-recovery authorization token replay detected.',
          'PASSWORD_RECOVERY_TOKEN_REPLAYED'
        );
      }
      if (
        evt?.newValues &&
        typeof evt.newValues === 'object' &&
        evt.newValues.targetUserId === target.id
      ) {
        throw new DevPasswordRecoveryError(
          'Blocked: Single-use DEV Super Admin password recovery has already been consumed for this account.',
          'PASSWORD_RECOVERY_ALREADY_CONSUMED'
        );
      }
    }

    const existingPhoneHash = target.adminProfile.phone;
    const updated = await tx.adminProfile.updateMany({
      where: {
        id: target.adminProfile.id,
        userId: target.id,
        phone: existingPhoneHash,
      },
      data: {
        phone: newPasswordHash,
      },
    });

    if (updated.count !== 1) {
      throw new DevPasswordRecoveryError(
        'Blocked: Concurrent password update detected during recovery.',
        'PASSWORD_RECOVERY_CONFLICT'
      );
    }

    const auditEvt = await tx.auditEvent.create({
      data: {
        adminId: target.id,
        action: PASSWORD_RECOVERY_AUDIT_ACTION,
        entityType: 'AdminProfile',
        entityId: target.adminProfile.id,
        oldValues: {
          hadPasswordHash: Boolean(existingPhoneHash),
          role: target.role,
        },
        newValues: {
          recoveryMode: 'DEV_ONE_TIME_OPERATOR_PASSWORD_RECOVERY',
          targetUserId: target.id,
          targetEmail: target.email,
          operatorId: verifiedAuth.actorId,
          operatorRole: verifiedAuth.actorRole,
          nonceDigest: verifiedAuth.nonceDigest,
          passwordResetCompleted: true,
          twoFactorStatePreserved: true,
        },
        ipAddress: 'local-operator-cli',
        userAgent: 'scripts/dev-bootstrap-super-admin-password-reset.js',
      },
    });

    return {
      success: true,
      redactedDbTarget: dbSafety.redactedEndpoint,
      target: {
        id: target.id,
        email: target.email,
        role: target.role,
        adminProfileId: target.adminProfile.id,
      },
      auditEventId: auditEvt.id,
      nonceDigest: verifiedAuth.nonceDigest,
    };
  });
}

module.exports = {
  PASSWORD_RECOVERY_PURPOSE,
  PASSWORD_RECOVERY_AUDIT_ACTION,
  EXPECTED_TARGET_UUID,
  EXPECTED_TARGET_EMAIL,
  EXPECTED_TARGET_ROLE,
  DevPasswordRecoveryError,
  createPasswordRecoveryToken,
  verifyPasswordRecoveryToken,
  validatePreExecutionGuards,
  readMaskedInput,
  executeDevSuperAdminPasswordRecovery,
};
