/**
 * Offline Safety Test Suite — Phase D.10B.3.9 (`migrate-dev-resolve-guarded.js`)
 *
 * Executes completely offline with mocked `spawnSync` (zero DB connections,
 * zero Prisma CLI invocations).
 */

const assert = require('assert');
const { runGuardedDevResolve } = require('./migrate-dev-resolve-guarded');

const DEV_DB_URL = 'postgresql://user_dev:secret_dev_pw@localhost:5432/mkai2_dev?sslmode=disable';
const DEV_DIRECT_URL = 'postgresql://user_dev:secret_dev_pw@localhost:5432/mkai2_dev?sslmode=disable';
const PROD_DB_URL = 'postgresql://user_prod:secret_prod_pw@ep-dry-king-123456.ap-southeast-1.aws.neon.tech/mkai2_prod?sslmode=require';
const UNKNOWN_DB_URL = 'postgresql://user_x:secret_x@db.unknown-host.invalid/mkai2?sslmode=require';
const MISMATCHED_DIRECT_URL = 'postgresql://user_dev:secret_dev_pw@localhost:5432/other_db?sslmode=disable';

function withEnv(vars, fn) {
  const prev = {
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    DIRECT_URL: process.env.DIRECT_URL,
  };
  process.env.NODE_ENV = vars.NODE_ENV || 'development';
  if (vars.DATABASE_URL !== undefined) process.env.DATABASE_URL = vars.DATABASE_URL;
  else delete process.env.DATABASE_URL;
  if (vars.DIRECT_URL !== undefined) process.env.DIRECT_URL = vars.DIRECT_URL;
  else delete process.env.DIRECT_URL;
  try {
    return fn();
  } finally {
    if (prev.NODE_ENV !== undefined) process.env.NODE_ENV = prev.NODE_ENV;
    else delete process.env.NODE_ENV;
    if (prev.DATABASE_URL !== undefined) process.env.DATABASE_URL = prev.DATABASE_URL;
    else delete process.env.DATABASE_URL;
    if (prev.DIRECT_URL !== undefined) process.env.DIRECT_URL = prev.DIRECT_URL;
    else delete process.env.DIRECT_URL;
  }
}

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}: ${err.stack || err.message}`);
  }
}

console.log('\n=== Phase D.10B.3.9 Guarded DEV Resolve Wrapper Tests ===\n');

test('1. Approved DEV + 20261109073415_init permits mocked spawn without leaking credentials', () => {
  let spawned = null;
  const logs = [];
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init'],
        spawnSyncFn: (cmd, args, opts) => {
          spawned = { cmd, args, opts };
          return { status: 0 };
        },
        logFn: (m) => logs.push(m),
        errorFn: (m) => logs.push(m),
      })
  );
  assert.strictEqual(code, 0);
  assert.strictEqual(spawned.cmd, process.execPath);
  assert.deepStrictEqual(spawned.args.slice(1), ['migrate', 'resolve', '--applied', '20261109073415_init']);
  assert.ok(!logs.join('\n').includes('secret_dev_pw'));
});

test('2. Approved DEV + 20261204_phase_d2_admin_password_reset permits mocked spawn', () => {
  let spawned = null;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261204_phase_d2_admin_password_reset'],
        spawnSyncFn: (cmd, args, opts) => {
          spawned = { cmd, args, opts };
          return { status: 0 };
        },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 0);
  assert.deepStrictEqual(spawned.args.slice(1), [
    'migrate',
    'resolve',
    '--applied',
    '20261204_phase_d2_admin_password_reset',
  ]);
});

test('3. Production NODE_ENV rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'production', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('4. Production endpoint rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: PROD_DB_URL, DIRECT_URL: PROD_DB_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('5. Unknown endpoint rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: UNKNOWN_DB_URL, DIRECT_URL: UNKNOWN_DB_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('6. Missing DATABASE_URL rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('7. Missing DIRECT_URL rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('8. DATABASE_URL and DIRECT_URL mismatch rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: MISMATCHED_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('9. Unauthorized migration name rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261205_phase_d9a2_invoice_sequence'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('10. Missing --applied rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['20261109073415_init'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('11. Alternate operation --rolled-back rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--rolled-back', '20261109073415_init'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('12. Additional arbitrary arguments rejected without spawn', () => {
  let spawns = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init', '--force'],
        spawnSyncFn: () => { spawns++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawns, 0);
});

test('13. Child process error propagates nonzero exit code', () => {
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init'],
        spawnSyncFn: () => ({ error: new Error('ENOENT') }),
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
});

test('14. Child nonzero exit code propagates', () => {
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevResolve({
        argv: ['--applied', '20261109073415_init'],
        spawnSyncFn: () => ({ status: 3 }),
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 3);
});

console.log(`\nPhase D.10B.3.9 Test Summary: ${passed}/${passed + failed} passed\n`);
if (failed > 0) process.exit(1);
