#!/usr/bin/env node
/**
 * Fail-Closed Guarded DEV Migration Wrapper
 *
 * Validates DATABASE_URL and DIRECT_URL via `_dbGuard.js` BEFORE spawning
 * `prisma migrate deploy`. Never prints credentials or connection strings.
 */

const { spawnSync } = require('child_process');
const { validateDatabaseScriptSafety } = require('./_dbGuard');

function runGuardedDevMigration(deps = {}) {
  const env = deps.env || process.env;
  const validateFn = deps.validateFn || validateDatabaseScriptSafety;
  const spawnSyncFn = deps.spawnSyncFn || spawnSync;
  const logFn = deps.logFn || console.log;
  const errorFn = deps.errorFn || console.error;

  let verification;
  try {
    verification = validateFn({
      mode: 'mutate',
      scriptName: 'migrate-dev-guarded',
      argv: ['--confirm-destructive-dev'],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Database safety guard rejected execution.';
    errorFn(`[MIGRATE-GUARD BLOCKED] ${msg}`);
    return 1;
  }

  if (
    !verification ||
    verification.safe !== true ||
    (verification.targetKind !== 'neon-dev' && verification.targetKind !== 'local-postgres')
  ) {
    errorFn('[MIGRATE-GUARD BLOCKED] Unapproved or unverified database target.');
    return 1;
  }

  const databaseUrl = String(env.DATABASE_URL || '').trim();
  const directUrl = String(env.DIRECT_URL || '').trim();
  if (!databaseUrl || !directUrl) {
    errorFn('[MIGRATE-GUARD BLOCKED] Both DATABASE_URL and DIRECT_URL are required.');
    return 1;
  }

  logFn(`[MIGRATE-GUARD] Verified target=${verification.redactedEndpoint}; running prisma migrate deploy`);

  const prismaCliPath = deps.prismaCliPath || require.resolve('prisma/build/index.js');
  const childEnv = {
    ...env,
    DATABASE_URL: databaseUrl,
    DIRECT_URL: directUrl,
  };

  const result = spawnSyncFn(process.execPath, [prismaCliPath, 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: childEnv,
  });

  if (result.error) {
    errorFn(`[MIGRATE-GUARD ERROR] Failed to invoke Prisma CLI: ${result.error.message}`);
    return 1;
  }

  if (result.signal) {
    errorFn(`[MIGRATE-GUARD ERROR] Prisma CLI terminated by signal ${result.signal}.`);
    return 1;
  }

  return typeof result.status === 'number' ? result.status : 1;
}

if (require.main === module) {
  const exitCode = runGuardedDevMigration();
  process.exit(exitCode);
}

module.exports = { runGuardedDevMigration };
