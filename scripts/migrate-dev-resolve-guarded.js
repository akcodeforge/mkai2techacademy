#!/usr/bin/env node
/**
 * Fail-Closed Guarded DEV Migration Resolution Wrapper
 *
 * Strictly permits ONLY:
 *   prisma migrate resolve --applied 20261109073415_init
 *   prisma migrate resolve --applied 20261204_phase_d2_admin_password_reset
 * against an approved DEV database validated by `_dbGuard.js`.
 */

const { spawnSync } = require('child_process');
const { validateDatabaseScriptSafety } = require('./_dbGuard');

const APPROVED_RESOLVE_MIGRATIONS = new Set([
  '20261109073415_init',
  '20261204_phase_d2_admin_password_reset',
]);

function runGuardedDevResolve(deps = {}) {
  const argv = Array.isArray(deps.argv) ? deps.argv : process.argv.slice(2);
  const env = deps.env || process.env;
  const validateFn = deps.validateFn || validateDatabaseScriptSafety;
  const spawnSyncFn = deps.spawnSyncFn || spawnSync;
  const logFn = deps.logFn || console.log;
  const errorFn = deps.errorFn || console.error;

  // Strict argument validation: exact ['--applied', '<approved-migration-name>']
  if (argv.length !== 2 || argv[0] !== '--applied') {
    errorFn(
      '[RESOLVE-GUARD BLOCKED] Usage: node scripts/migrate-dev-resolve-guarded.js --applied <approved-migration-name>'
    );
    return 1;
  }

  const migrationName = String(argv[1] || '').trim();
  if (!APPROVED_RESOLVE_MIGRATIONS.has(migrationName)) {
    errorFn(`[RESOLVE-GUARD BLOCKED] Migration '${migrationName}' is not in the approved resolve allowlist.`);
    return 1;
  }

  let verification;
  try {
    verification = validateFn({
      mode: 'mutate',
      scriptName: 'migrate-dev-resolve-guarded',
      argv: ['--confirm-destructive-dev'],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Database safety guard rejected execution.';
    errorFn(`[RESOLVE-GUARD BLOCKED] ${msg}`);
    return 1;
  }

  if (
    !verification ||
    verification.safe !== true ||
    (verification.targetKind !== 'neon-dev' && verification.targetKind !== 'local-postgres')
  ) {
    errorFn('[RESOLVE-GUARD BLOCKED] Unapproved or unverified database target.');
    return 1;
  }

  const databaseUrl = String(env.DATABASE_URL || '').trim();
  const directUrl = String(env.DIRECT_URL || '').trim();
  if (!databaseUrl || !directUrl) {
    errorFn('[RESOLVE-GUARD BLOCKED] Both DATABASE_URL and DIRECT_URL are required.');
    return 1;
  }

  logFn(
    `[RESOLVE-GUARD] Verified target=${verification.redactedEndpoint}; running prisma migrate resolve --applied ${migrationName}`
  );

  const prismaCliPath = deps.prismaCliPath || require.resolve('prisma/build/index.js');
  const childEnv = {
    ...env,
    DATABASE_URL: databaseUrl,
    DIRECT_URL: directUrl,
  };

  const result = spawnSyncFn(
    process.execPath,
    [prismaCliPath, 'migrate', 'resolve', '--applied', migrationName],
    {
      stdio: 'inherit',
      env: childEnv,
    }
  );

  if (result.error) {
    errorFn(`[RESOLVE-GUARD ERROR] Failed to invoke Prisma CLI: ${result.error.message}`);
    return 1;
  }

  if (result.signal) {
    errorFn(`[RESOLVE-GUARD ERROR] Prisma CLI terminated by signal ${result.signal}.`);
    return 1;
  }

  return typeof result.status === 'number' ? result.status : 1;
}

if (require.main === module) {
  const exitCode = runGuardedDevResolve();
  process.exit(exitCode);
}

module.exports = {
  APPROVED_RESOLVE_MIGRATIONS,
  runGuardedDevResolve,
};
