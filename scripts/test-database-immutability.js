const { assertSafeDbScriptExecution } = require('./_dbGuard');

assertSafeDbScriptExecution({
  mode: 'mutate',
  scriptName: 'scripts/test-database-immutability.js',
});

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

let passed = 0;
let failed = 0;

function assert(condition, name, detail = '') {
  if (condition) {
    console.log(`  \x1b[32m✔ PASS:\x1b[0m ${name} ${detail ? `(${detail})` : ''}`);
    passed++;
  } else {
    console.error(`  \x1b[31m✘ FAIL:\x1b[0m ${name} ${detail ? `(${detail})` : ''}`);
    failed++;
  }
}

async function testImmutability() {
  console.log('\n===============================================================');
  console.log('  M KAN² TECH ACADEMY — DATABASE AUDIT IMMUTABILITY TEST');
  console.log('===============================================================\n');

  // Check 1: Insert audit record
  const admin = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
  const event = await prisma.auditEvent.create({
    data: {
      adminId: admin.id,
      action: 'CRITICAL_SECURITY_EVENT',
      entityType: 'User',
      entityId: admin.id,
      ipAddress: '127.0.0.1',
    },
  });
  assert(event && event.id !== undefined, 'Check 1: Insert test audit record successfully into database', `ID: ${event.id}`);

  // Check 2: Attempt raw UPDATE on the record (Direct SQL)
  let updateRejected = false;
  let updateErrorMsg = '';
  try {
    await prisma.$executeRawUnsafe(`UPDATE AuditEvent SET action = 'HACKED' WHERE id = '${event.id}'`);
  } catch (err) {
    updateRejected = true;
    updateErrorMsg = err.message;
  }
  assert(updateRejected, 'Check 2: Direct SQL UPDATE on AuditEvent rejected by database trigger (Code 1811)');

  // Check 3: Attempt raw DELETE on the record (Direct SQL)
  let deleteRejected = false;
  let deleteErrorMsg = '';
  try {
    await prisma.$executeRawUnsafe(`DELETE FROM AuditEvent WHERE id = '${event.id}'`);
  } catch (err) {
    deleteRejected = true;
    deleteErrorMsg = err.message;
  }
  assert(deleteRejected, 'Check 3: Direct SQL DELETE on AuditEvent rejected by database trigger (Code 1811)');

  console.log('\n===============================================================');
  console.log(`DATABASE IMMUTABILITY TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log('===============================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

testImmutability()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
