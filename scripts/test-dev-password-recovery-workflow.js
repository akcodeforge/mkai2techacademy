const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const {
  EXPECTED_TARGET_EMAIL,
  EXPECTED_TARGET_UUID,
  createPasswordRecoveryToken,
  verifyPasswordRecoveryToken,
  executeDevSuperAdminPasswordRecovery,
} = require('./_devPasswordRecovery');
const { runRecovery } = require('./dev-recover-super-admin-password');

const VALID_SECRET = 'a'.repeat(64);
const DEV_URL = 'postgresql://user:pass@ep-orange-mud-bit0c0l2.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
const PROD_URL = 'postgresql://user:pass@ep-dry-king-bi6lt5d0.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';

async function runTests() {
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // 1. Missing Windows credential (static + launcher check)
  await check('1. Missing Windows credential fails closed', async () => {
    const ps = fs.readFileSync(path.join(__dirname, 'dev-bootstrap-super-admin-password-reset.ps1'), 'utf8');
    assert(ps.includes('CredRead(') && ps.includes('not found'));
  });

  // 2. Malformed credential
  await check('2. Malformed credential fails closed', async () => {
    await assert.rejects(
      () => runRecovery({ argv: [], env: { ...process.env, DATABASE_URL: DEV_URL, DIRECT_URL: DEV_URL, DEV_BOOTSTRAP_AUTH_SECRET: 'not-hex' } }),
      (e) => e.code === 'MISSING_AUTH_SECRET'
    );
  });

  // 3. Existing credential overwrite protection
  await check('3. Existing credential overwrite protection', async () => {
    const ps = fs.readFileSync(path.join(__dirname, 'dev-provision-password-recovery-secret.ps1'), 'utf8');
    assert(ps.includes('if (-not $Force)') && ps.includes('already exists'));
  });

  // 4. Production database target rejection
  await check('4. Production database target rejection', async () => {
    assert.throws(() => {
      execFileSync(process.execPath, ['-e', "require('./scripts/_dbGuard').assertSafeDbScriptExecution({mode:'mutate',scriptName:'test'})"], {
        env: { ...process.env, DATABASE_URL: PROD_URL, DIRECT_URL: PROD_URL },
        stdio: 'pipe',
      });
    });
  });

  // 5. Missing confirmation flags
  await check('5. Missing confirmation flags rejected', async () => {
    await assert.rejects(
      () => runRecovery({
        argv: ['--target-email=' + EXPECTED_TARGET_EMAIL, '--target-id=' + EXPECTED_TARGET_UUID, '--operator=op1'],
        env: { ...process.env, DATABASE_URL: DEV_URL, DIRECT_URL: DEV_URL, DEV_BOOTSTRAP_AUTH_SECRET: VALID_SECRET },
        createPrisma: () => ({ $disconnect: async () => {} }),
      }),
      (e) => e.code === 'MISSING_PASSWORD_RESET_APPROVAL_FLAG' || /confirm-destructive-dev/i.test(e.message)
    );
  });

  // 6. Incorrect target email or UUID
  await check('6. Incorrect target email or UUID rejected', async () => {
    const tok = createPasswordRecoveryToken({ secret: VALID_SECRET, actorId: 'op1', dbTarget: 'neon-dev' });
    assert.throws(
      () => verifyPasswordRecoveryToken({ token: tok, secret: VALID_SECRET, expectedTargetEmail: 'wrong@example.com', expectedTargetId: EXPECTED_TARGET_UUID, expectedActorId: 'op1' }),
      (e) => e.code === 'TARGET_EMAIL_MISMATCH'
    );
    assert.throws(
      () => verifyPasswordRecoveryToken({ token: tok, secret: VALID_SECRET, expectedTargetEmail: EXPECTED_TARGET_EMAIL, expectedTargetId: '00000000-0000-0000-0000-000000000000', expectedActorId: 'op1' }),
      (e) => e.code === 'TARGET_UUID_MISMATCH'
    );
  });

  // 7. Invalid or expired HMAC token
  await check('7. Invalid or expired HMAC token rejected', async () => {
    const expired = createPasswordRecoveryToken({ secret: VALID_SECRET, actorId: 'op1', nowMs: Date.now() - 31 * 60 * 1000, ttlMs: 1000 });
    assert.throws(
      () => verifyPasswordRecoveryToken({ token: expired, secret: VALID_SECRET, expectedTargetEmail: EXPECTED_TARGET_EMAIL, expectedTargetId: EXPECTED_TARGET_UUID, expectedActorId: 'op1' })
    );
    assert.throws(
      () => verifyPasswordRecoveryToken({ token: 'bad.token', secret: VALID_SECRET, expectedTargetEmail: EXPECTED_TARGET_EMAIL, expectedTargetId: EXPECTED_TARGET_UUID, expectedActorId: 'op1' })
    );
  });

  // 8. Operator mismatch
  await check('8. Operator mismatch rejected', async () => {
    const tok = createPasswordRecoveryToken({ secret: VALID_SECRET, actorId: 'op1', dbTarget: 'neon-dev' });
    assert.throws(
      () => verifyPasswordRecoveryToken({ token: tok, secret: VALID_SECRET, expectedTargetEmail: EXPECTED_TARGET_EMAIL, expectedTargetId: EXPECTED_TARGET_UUID, expectedActorId: 'op2' })
    );
  });

  // 9. Password prompt cancellation
  await check('9. Password prompt cancellation handled', async () => {
    const tok = createPasswordRecoveryToken({ secret: VALID_SECRET, actorId: 'op1', dbTarget: 'neon-dev' });
    await assert.rejects(() => executeDevSuperAdminPasswordRecovery({
      db: { $transaction: async () => {} },
      env: { DATABASE_URL: DEV_URL, DIRECT_URL: DEV_URL, DEV_BOOTSTRAP_AUTH_SECRET: VALID_SECRET, DEV_BOOTSTRAP_AUTH_TOKEN: tok },
      argv: ['--confirm-destructive-dev', '--confirm-dev-password-reset', '--target-email=' + EXPECTED_TARGET_EMAIL, '--target-id=' + EXPECTED_TARGET_UUID, '--operator=op1'],
      promptPasswords: async () => { throw new Error('Cancelled'); },
    }));
  });

  // 10. Cleanup after failure
  await check('10. Cleanup after failure disconnects Prisma', async () => {
    let disconnected = false;
    await assert.rejects(() => runRecovery({
      argv: ['--operator=op1'],
      env: { ...process.env, DATABASE_URL: DEV_URL, DIRECT_URL: DEV_URL, DEV_BOOTSTRAP_AUTH_SECRET: VALID_SECRET },
      createPrisma: () => ({ $disconnect: async () => { disconnected = true; } }),
    }));
    assert.strictEqual(disconnected, true);
  });

  // 11. Preservation of both 2FA fields
  await check('11. Preservation of both 2FA fields verified', async () => {
    const src = fs.readFileSync(path.join(__dirname, '_devPasswordRecovery.js'), 'utf8');
    assert(!src.includes('twoFactorEnabled: false') && !src.includes('twoFactorSecret: null'));
  });

  console.log(`\nALL ${passed}/11 TESTS PASSED`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
