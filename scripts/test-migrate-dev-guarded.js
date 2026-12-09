/**
 * Safety Test Suite — Phase D.10B.1.2 (`migrate-dev-guarded.js`)
 *
 * Executes completely offline with mocked `spawnSync` (zero DB connections,
 * zero Prisma CLI invocations).
 */

const assert = require('assert');
const { runGuardedDevMigration } = require('./migrate-dev-guarded');

const DEV_DB_URL = 'postgresql://user_dev:secret_dev_pw@localhost:5432/mkai2_dev?sslmode=disable';
const DEV_DIRECT_URL = 'postgresql://user_dev:secret_dev_pw@localhost:5432/mkai2_dev?sslmode=disable';
const PROD_DB_URL = 'postgresql://user_prod:secret_prod_pw@ep-dry-king-123456.ap-southeast-1.aws.neon.tech/mkai2_prod?sslmode=require';
const UNKNOWN_DB_URL = 'postgresql://user_x:secret_x@db.unknown-host.invalid/mkai2?sslmode=require';
const MISMATCHED_DIRECT_URL = 'postgresql://user_dev:secret_dev_pw@ep-orange-mud-bit0c0l2.ap-southeast-1.aws.neon.tech/other_db?sslmode=require';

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

console.log('\n=== Phase D.10B.1.2 Guarded DEV Migration Wrapper Tests ===\n');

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

test('1. Approved DEV configuration passes validation and invokes only prisma migrate deploy', () => {
  let spawned = null;
  const logs = [];
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevMigration({
        spawnSyncFn: (cmd, args, opts) => {
          spawned = { cmd, args, opts };
          return { status: 0 };
        },
        logFn: (m) => logs.push(m),
        errorFn: (m) => logs.push(m),
      })
  );
  assert.strictEqual(code, 0, `Logs: ${logs.join(' | ')}`);
  assert.ok(spawned);
  assert.strictEqual(spawned.cmd, process.execPath);
  assert.strictEqual(spawned.args.length, 3);
  assert.ok(spawned.args[0].endsWith('index.js'));
  assert.strictEqual(spawned.args[1], 'migrate');
  assert.strictEqual(spawned.args[2], 'deploy');
  assert.strictEqual(spawned.opts.env.DATABASE_URL, DEV_DB_URL);
  assert.strictEqual(spawned.opts.env.DIRECT_URL, DEV_DIRECT_URL);
  assert.ok(!logs.join('\n').includes('secret_dev_pw'));
});

test('2. Production NODE_ENV is rejected without spawning Prisma', () => {
  let spawnCount = 0;
  const code = withEnv(
    { NODE_ENV: 'production', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevMigration({
        spawnSyncFn: () => { spawnCount++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawnCount, 0);
});

test('3. Production database endpoint is rejected without spawning Prisma', () => {
  let spawnCount = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: PROD_DB_URL, DIRECT_URL: PROD_DB_URL },
    () =>
      runGuardedDevMigration({
        spawnSyncFn: () => { spawnCount++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawnCount, 0);
});

test('4. Unknown endpoint is rejected without spawning Prisma', () => {
  let spawnCount = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: UNKNOWN_DB_URL, DIRECT_URL: UNKNOWN_DB_URL },
    () =>
      runGuardedDevMigration({
        spawnSyncFn: () => { spawnCount++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawnCount, 0);
});

test('5. Missing DATABASE_URL is rejected without spawning Prisma', () => {
  let spawnCount = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevMigration({
        spawnSyncFn: () => { spawnCount++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawnCount, 0);
});

test('6. Mismatched DATABASE_URL and DIRECT_URL are rejected without spawning Prisma', () => {
  let spawnCount = 0;
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: MISMATCHED_DIRECT_URL },
    () =>
      runGuardedDevMigration({
        spawnSyncFn: () => { spawnCount++; return { status: 0 }; },
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(spawnCount, 0);
});

test('7. Prisma child-process failure propagates nonzero exit code', () => {
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevMigration({
        spawnSyncFn: () => ({ status: 2 }),
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 2);
});

test('8. Prisma spawn error returns nonzero exit code', () => {
  const code = withEnv(
    { NODE_ENV: 'development', DATABASE_URL: DEV_DB_URL, DIRECT_URL: DEV_DIRECT_URL },
    () =>
      runGuardedDevMigration({
        spawnSyncFn: () => ({ error: new Error('ENOENT') }),
        logFn: () => {},
        errorFn: () => {},
      })
  );
  assert.strictEqual(code, 1);
});

console.log(`\nPhase D.10B.1.2 Test Summary: ${passed}/${passed + failed} passed\n`);
if (failed > 0) process.exit(1);
