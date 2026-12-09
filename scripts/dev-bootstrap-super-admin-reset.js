const { assertSafeDbScriptExecution } = require('./_dbGuard');
const { executeDevSuperAdminBootstrapReset } = require('./_devBootstrapRecovery');

/**
 * Controlled Single-Use Neon DEV Super Admin 2FA Bootstrap Reset Entrypoint.
 * Must NEVER run in production, on production endpoints, or without signed one-time authorization.
 */
async function main() {
  assertSafeDbScriptExecution({
    mode: 'mutate',
    scriptName: 'scripts/dev-bootstrap-super-admin-reset.js',
  });

  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();

  try {
    const result = await executeDevSuperAdminBootstrapReset({
      db: prisma,
      env: process.env,
      argv: process.argv.slice(2),
    });

    console.log(
      `[DEV-BOOTSTRAP] Single-use 2FA bootstrap reset completed for target=${result.target.email} targetKind=${result.redactedDbTarget} auditEventId=${result.auditEventId}. Target must authenticate with password and complete fresh enc:v1 2FA enrollment on /admin/login.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  const code = err && err.code ? ` code=${err.code}` : '';
  const msg = err instanceof Error ? err.message : 'DEV bootstrap execution blocked.';
  console.error(`[DEV-BOOTSTRAP BLOCKED]${code} ${msg}`);
  process.exit(1);
});
