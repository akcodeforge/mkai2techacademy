const { assertSafeDbScriptExecution } = require('./_dbGuard');
const {
  EXPECTED_TARGET_EMAIL,
  EXPECTED_TARGET_UUID,
  DevPasswordRecoveryError,
  createPasswordRecoveryToken,
  readMaskedInput,
  executeDevSuperAdminPasswordRecovery,
} = require('./_devPasswordRecovery');

function getArgValue(argv, prefix) {
  const hit = argv.find((arg) => typeof arg === 'string' && arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : '';
}

/**
 * Single-process DEV-only Super Admin password recovery wrapper.
 * Note: --operator is self-asserted and does not independently authenticate a human;
 * it binds the in-memory HMAC token to the operator identifier for auditability.
 */
async function runRecovery({
  argv = process.argv.slice(2),
  env = process.env,
  createPrisma = () => {
    const { PrismaClient } = require('@prisma/client');
    return new PrismaClient();
  },
  promptPasswords = async () => {
    const newPassword = await readMaskedInput('Enter new Super Admin password: ');
    const confirmPassword = await readMaskedInput('Confirm new Super Admin password: ');
    return { newPassword, confirmPassword };
  },
} = {}) {
  assertSafeDbScriptExecution({
    mode: 'mutate',
    scriptName: 'scripts/dev-recover-super-admin-password.js',
  });

  const secret = String(env.DEV_BOOTSTRAP_AUTH_SECRET || '').trim();
  if (!/^[0-9a-f]{64}$/.test(secret)) {
    throw new DevPasswordRecoveryError(
      'Blocked: Pre-provisioned 64-char hex DEV_BOOTSTRAP_AUTH_SECRET is required.',
      'MISSING_AUTH_SECRET'
    );
  }

  const operatorId = getArgValue(argv, '--operator=').trim();
  if (!operatorId) {
    throw new DevPasswordRecoveryError(
      'Blocked: Explicit --operator identifier is required.',
      'UNAUTHORIZED_OPERATOR'
    );
  }

  const token = createPasswordRecoveryToken({
    secret,
    targetEmail: EXPECTED_TARGET_EMAIL,
    targetId: EXPECTED_TARGET_UUID,
    actorId: operatorId,
    actorRole: 'DEV_OPERATOR',
    dbTarget: 'neon-dev',
  });

  const runtimeEnv = {
    ...env,
    DEV_BOOTSTRAP_AUTH_SECRET: secret,
    DEV_BOOTSTRAP_AUTH_TOKEN: token,
  };

  const prisma = createPrisma();
  try {
    return await executeDevSuperAdminPasswordRecovery({
      db: prisma,
      env: runtimeEnv,
      argv,
      promptPasswords,
    });
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  runRecovery()
    .then((result) => {
      console.log(
        `[DEV-PASSWORD-RECOVERY] Password hash updated cleanly for target=${result.target.email} targetKind=${result.redactedDbTarget} auditEventId=${result.auditEventId}.`
      );
    })
    .catch((err) => {
      const code = err && err.code ? ` code=${err.code}` : '';
      const msg = err instanceof Error ? err.message : 'DEV password recovery blocked.';
      console.error(`[DEV-PASSWORD-RECOVERY BLOCKED]${code} ${msg}`);
      process.exit(1);
    });
}

module.exports = { runRecovery };
