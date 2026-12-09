const { assertSafeDbScriptExecution } = require('./_dbGuard');
const {
  validatePreExecutionGuards,
  readMaskedInput,
  executeDevSuperAdminPasswordRecovery,
} = require('./_devPasswordRecovery');

/**
 * Guarded, Single-Use Neon DEV Super Admin Password Recovery CLI.
 * Fails closed before Prisma initialization on any unsafe target or missing authorization.
 */
async function main() {
  assertSafeDbScriptExecution({
    mode: 'mutate',
    scriptName: 'scripts/dev-bootstrap-super-admin-password-reset.js',
  });

  const argv = process.argv.slice(2);
  validatePreExecutionGuards({ env: process.env, argv });

  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();

  try {
    const result = await executeDevSuperAdminPasswordRecovery({
      db: prisma,
      env: process.env,
      argv,
      promptPasswords: async () => {
        const newPassword = await readMaskedInput('Enter new Super Admin password: ');
        const confirmPassword = await readMaskedInput('Confirm new Super Admin password: ');
        return { newPassword, confirmPassword };
      },
    });

    console.log(
      `[DEV-PASSWORD-RECOVERY] Password hash updated cleanly for target=${result.target.email} targetKind=${result.redactedDbTarget} auditEventId=${result.auditEventId}. Proceed to /admin/login to sign in and complete 2FA enrollment.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  const code = err && err.code ? ` code=${err.code}` : '';
  const msg = err instanceof Error ? err.message : 'DEV password recovery blocked.';
  console.error(`[DEV-PASSWORD-RECOVERY BLOCKED]${code} ${msg}`);
  process.exit(1);
});
