/**
 * LEGACY SQLITE-ONLY SCRIPT (DO NOT RUN AGAINST POSTGRESQL / NEON)
 *
 * Intended database target: legacy local SQLite (`file:./dev.db`) during Stage 1 only.
 * The raw SQL below (`BEFORE UPDATE ... BEGIN SELECT RAISE(ABORT, ...)`) is SQLite syntax
 * and is incompatible with PostgreSQL / Neon.
 */
const { assertSafeDbScriptExecution } = require('./_dbGuard');

assertSafeDbScriptExecution({
  mode: 'sqlite-legacy',
  scriptName: 'scripts/setup-audit-triggers.js',
});

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function applyAuditTriggers() {
  console.log('Applying database-level immutability triggers on AuditEvent table...');

  // SQLite Triggers
  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER IF NOT EXISTS prevent_audit_update
    BEFORE UPDATE ON AuditEvent
    BEGIN
      SELECT RAISE(ABORT, 'AuditEvent is strictly immutable and append-only. UPDATE operations are forbidden.');
    END;
  `);

  await prisma.$executeRawUnsafe(`
    CREATE TRIGGER IF NOT EXISTS prevent_audit_delete
    BEFORE DELETE ON AuditEvent
    BEGIN
      SELECT RAISE(ABORT, 'AuditEvent is strictly immutable and append-only. DELETE operations are forbidden.');
    END;
  `);

  console.log('✓ SQLite database-level immutability triggers applied successfully.');
}

applyAuditTriggers()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
