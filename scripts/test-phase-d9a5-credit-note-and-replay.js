/**
 * Focused Test Suite — Phase D.9A.5
 * Credit Note Numbering & Payment Reliability Cleanup
 *
 * Clearly labeled scope:
 * - Tests 1–4 execute against real in-process PostgreSQL 16 (PGlite) with
 *   `production_postgresql_init.sql` + `20261206_phase_d9a5_credit_note_sequence/migration.sql`.
 * - Tests 5–6 execute against compiled TypeScript production route handlers
 *   with an in-memory Prisma mock and mocked `global.fetch`.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');

const repoRoot = path.resolve(__dirname, '..');
process.env.NODE_ENV = 'test';
process.env.NEXTAUTH_SECRET = 'isolated_phase_d9a5_jwt_secret_minimum_32_bytes';
process.env.CASHFREE_APP_ID = 'TEST_APP_ID_D9A5';
process.env.CASHFREE_SECRET_KEY = 'test_secret_key_d9a5_minimum_32_bytes';
process.env.CASHFREE_BASE_URL = 'https://sandbox.cashfree.com/pg';
process.env.CASHFREE_API_VERSION = '2023-08-01';
delete process.env.CASHFREE_ALLOW_DEV_MOCK;

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d9a5-tests-'));

function transpileFile(relPath, outName) {
  const srcPath = path.join(repoRoot, relPath);
  const src = fs.readFileSync(srcPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const outPath = path.join(compiledDir, outName);
  fs.writeFileSync(outPath, transpiled.outputText, 'utf8');
  return outPath;
}

const compiled = {
  types: transpileFile('src/lib/types.ts', 'types.js'),
  taxConfig: transpileFile('src/lib/config/taxConfig.ts', 'taxConfig.js'),
  session: transpileFile('src/lib/auth/session.ts', 'session.js'),
  rbac: transpileFile('src/lib/auth/rbac.ts', 'rbac.js'),
  cashfree: transpileFile('src/lib/payments/cashfree.ts', 'cashfree.js'),
  commerceService: transpileFile('src/lib/services/commerceService.ts', 'commerceService.js'),
  upiProofStorage: transpileFile('src/lib/storage/upiProofStorage.ts', 'upiProofStorage.js'),
  createOrderRoute: transpileFile('src/app/api/checkout/create-order/route.ts', 'createOrderRoute.js'),
  submitUpiProofRoute: transpileFile('src/app/api/checkout/submit-upi-proof/route.ts', 'submitUpiProofRoute.js'),
  upiVerifyRoute: transpileFile('src/app/api/admin/super/upi-payments/[id]/verify/route.ts', 'upiVerifyRoute.js'),
};

const mockCookiesState = { token: null };
class MockNextResponse {
  constructor(body, init = {}) {
    this.status = init.status || 200;
    this.body = body;
    this.headers = new Map(Object.entries(init.headers || {}));
  }
  async json() {
    return this.body;
  }
  static json(body, init = {}) {
    return new MockNextResponse(body, init);
  }
}

const mockNextServer = {
  NextRequest: class MockNextRequest {},
  NextResponse: MockNextResponse,
};

const mockNextHeaders = {
  cookies: () => ({
    get(name) {
      if (name === 'mkan2_session' && mockCookiesState.token) {
        return { name, value: mockCookiesState.token };
      }
      return undefined;
    },
  }),
};

const USERS = {
  student1: {
    id: 'stu-d9a5-1',
    name: 'UPI Student',
    email: 'upi.student@example.invalid',
    role: 'STUDENT',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    twoFactorVerified: false,
    twoFactorEnabled: false,
  },
  superAdmin1: {
    id: 'adm-d9a5-1',
    name: 'UPI Super Admin',
    email: 'upi.admin@example.invalid',
    role: 'SUPER_ADMIN',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    twoFactorVerified: true,
    twoFactorEnabled: true,
  },
};

let seqId = 1;
let invoiceSeq = 0;
const nextId = (p) => `${p}-${seqId++}`;

const store = {
  courses: [
    {
      id: 'course-d9a5-1',
      title: 'Manual UPI Launch Course',
      isPublished: true,
      basePrice: 1999,
      discountedPrice: 1499,
      validityType: 'YEAR_1',
      customDays: null,
    },
  ],
  batches: [],
  studentProfiles: [
    { id: 'sp-d9a5-1', userId: USERS.student1.id, mobile: '9876543210', state: 'Karnataka', referredById: null },
  ],
  paymentSettings: [
    {
      id: 'default',
      isManualUpiEnabled: true,
      upiId: 'academy@upi',
      displayName: 'M KAI2 TECH ACADEMY',
      qrImageUrl: '/qr/upi.png',
      studentInstructions: 'Pay exact amount and submit UTR.',
      supportContact: 'support@example.invalid',
    },
  ],
  orders: [],
  payments: [],
  invoices: [],
  entitlements: [],
  manualUpiSubmissions: [],
  notifications: [],
  auditEvents: [],
};

function resetStore() {
  seqId = 1;
  invoiceSeq = 0;
  store.orders = [];
  store.payments = [];
  store.invoices = [];
  store.entitlements = [];
  store.manualUpiSubmissions = [];
  store.notifications = [];
  store.auditEvents = [];
}

function matchesWhere(row, where) {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
      if ('in' in v && !v.in.includes(row[k])) return false;
      else if ('gt' in v && !(new Date(row[k]) > new Date(v.gt))) return false;
    } else if (row[k] !== v) {
      return false;
    }
  }
  return true;
}

function attachOrderRelations(o) {
  if (!o) return null;
  return {
    ...o,
    user: Object.values(USERS).find((u) => u.id === o.userId)
      ? {
          ...Object.values(USERS).find((u) => u.id === o.userId),
          studentProfile: store.studentProfiles.find((sp) => sp.userId === o.userId) || null,
        }
      : null,
    course: store.courses.find((c) => c.id === o.courseId) || null,
    batch: store.batches.find((b) => b.id === o.batchId) || null,
    payments: store.payments.filter((p) => p.orderId === o.id),
    invoice: store.invoices.find((i) => i.orderId === o.id) || null,
    entitlement: store.entitlements.find((e) => e.orderId === o.id) || null,
    upiSubmissions: store.manualUpiSubmissions.filter((s) => s.orderId === o.id),
  };
}

function makePrismaClient(currentStore) {
  return {
    $queryRaw: async () => {
      invoiceSeq += 1;
      return [{ seq: BigInt(invoiceSeq) }];
    },
    user: {
      findUnique: async ({ where }) =>
        Object.values(USERS).find((u) => (where.id ? u.id === where.id : u.email === where.email)) || null,
      findFirst: async ({ where }) =>
        Object.values(USERS).find((u) => (where?.role ? u.role === where.role : true)) || null,
    },
    course: { findUnique: async ({ where }) => currentStore.courses.find((c) => c.id === where.id) || null },
    batch: { findUnique: async ({ where }) => currentStore.batches.find((b) => b.id === where.id) || null },
    studentProfile: {
      findUnique: async ({ where }) => currentStore.studentProfiles.find((sp) => sp.userId === where.userId) || null,
      updateMany: async () => ({ count: 1 }),
    },
    paymentSetting: {
      findUnique: async ({ where }) => currentStore.paymentSettings.find((p) => p.id === where.id) || null,
    },
    coupon: { findUnique: async () => null },
    rewardLedger: { findMany: async () => [] },
    order: {
      findUnique: async ({ where, include }) => {
        let found = null;
        if (where.id) found = currentStore.orders.find((o) => o.id === where.id);
        else if (where.orderNumber) found = currentStore.orders.find((o) => o.orderNumber === where.orderNumber);
        else if (where.idempotencyKey) found = currentStore.orders.find((o) => o.idempotencyKey === where.idempotencyKey);
        if (!found) return null;
        return include ? attachOrderRelations(found) : { ...found };
      },
      findFirst: async ({ where }) => {
        const found = currentStore.orders.find((o) => matchesWhere(o, where));
        return found ? { ...found } : null;
      },
      create: async ({ data }) => {
        const rec = { id: nextId('ord'), cashfreeOrderId: null, createdAt: new Date(), updatedAt: new Date(), ...data };
        currentStore.orders.push(rec);
        return { ...rec };
      },
      update: async ({ where, data }) => {
        const o = currentStore.orders.find((x) => x.id === where.id);
        Object.assign(o, data, { updatedAt: new Date() });
        return { ...o };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const o of currentStore.orders) {
          if (matchesWhere(o, where)) {
            Object.assign(o, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      },
    },
    payment: {
      findUnique: async ({ where }) => currentStore.payments.find((p) => p.gatewayTxnId === where.gatewayTxnId) || null,
      create: async ({ data }) => {
        const rec = { id: nextId('pay'), receivedAt: new Date(), ...data };
        currentStore.payments.push(rec);
        return rec;
      },
    },
    invoice: {
      findUnique: async ({ where }) => currentStore.invoices.find((i) => i.orderId === where.orderId) || null,
      create: async ({ data }) => {
        const rec = { id: nextId('inv'), issuedAt: new Date(), ...data };
        currentStore.invoices.push(rec);
        return rec;
      },
    },
    entitlement: {
      findFirst: async ({ where }) => currentStore.entitlements.find((e) => matchesWhere(e, where)) || null,
      findUnique: async ({ where }) => currentStore.entitlements.find((e) => e.orderId === where.orderId) || null,
      create: async ({ data }) => {
        const rec = { id: nextId('ent'), isActive: true, createdAt: new Date(), ...data };
        currentStore.entitlements.push(rec);
        return rec;
      },
    },
    manualUpiSubmission: {
      findUnique: async ({ where }) => currentStore.manualUpiSubmissions.find((s) => s.utrNumber === where.utrNumber) || null,
      create: async ({ data }) => {
        if (currentStore.manualUpiSubmissions.some((s) => s.utrNumber === data.utrNumber)) {
          const err = new Error('Unique constraint failed on utrNumber');
          err.code = 'P2002';
          throw err;
        }
        const rec = { id: nextId('sub'), status: 'PENDING_VERIFICATION', submittedAt: new Date(), ...data };
        currentStore.manualUpiSubmissions.push(rec);
        return rec;
      },
      update: async ({ where, data }) => {
        const s = currentStore.manualUpiSubmissions.find((x) => x.id === where.id);
        if (s) Object.assign(s, data);
        return s;
      },
    },
    notification: { create: async ({ data }) => ({ id: nextId('notif'), ...data }) },
    auditEvent: { create: async ({ data }) => ({ id: nextId('aud'), ...data }) },
    $transaction: async (fn) => fn(makePrismaClient(currentStore)),
  };
}

const mockPrisma = makePrismaClient(store);
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'next/server') return mockNextServer;
  if (request === 'next/headers') return mockNextHeaders;
  if (request === '@/lib/prisma') return { __esModule: true, default: mockPrisma };
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/config/taxConfig') return require(compiled.taxConfig);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/rbac') return require(compiled.rbac);
  if (request === '@/lib/payments/cashfree') return require(compiled.cashfree);
  if (request === '@/lib/services/commerceService') return require(compiled.commerceService);
  if (request === '@/lib/storage/upiProofStorage') return require(compiled.upiProofStorage);
  if (!request.startsWith('.') && !request.startsWith('@/') && !path.isAbsolute(request)) {
    try {
      return originalLoad.call(this, require.resolve(request, { paths: [repoRoot] }), parent, isMain);
    } catch {}
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { signSessionToken } = require(compiled.session);
const { CommerceService } = require(compiled.commerceService);
const createOrderHandler = require(compiled.createOrderRoute);
const submitUpiProofHandler = require(compiled.submitUpiProofRoute);
const upiVerifyHandler = require(compiled.upiVerifyRoute);

function setAuthUser(user) {
  mockCookiesState.token = signSessionToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    tokenVersion: user.tokenVersion,
    twoFactorVerified: Boolean(user.twoFactorVerified),
  });
}

function makeJsonRequest(bodyObj, headersObj = {}) {
  const normalized = {};
  for (const [k, v] of Object.entries(headersObj)) normalized[k.toLowerCase()] = v;
  return {
    cookies: {
      get: (name) =>
        name === 'mkan2_session' && mockCookiesState.token ? { name, value: mockCookiesState.token } : undefined,
    },
    headers: { get: (name) => normalized[name.toLowerCase()] ?? null },
    json: async () => bodyObj,
  };
}

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}: ${err.stack || err.message}`);
  }
}

(async () => {
  console.log('\n=== Phase D.9A.5 Credit Note Sequence & Payment Reliability Tests ===\n');

  const initSql = fs.readFileSync(path.join(repoRoot, 'prisma/migrations/production_postgresql_init.sql'), 'utf8');
  const cnMigrationSql = fs.readFileSync(
    path.join(repoRoot, 'prisma/migrations/20261206_phase_d9a5_credit_note_sequence/migration.sql'),
    'utf8'
  );

  await test('1. [Real PGlite PostgreSQL] Existing credit-note backfill initializes sequence past max CN-XXXXX suffix', async () => {
    const db = new PGlite();
    await db.exec(initSql);
    await db.exec(`
      INSERT INTO "User" ("id","name","email","role","updatedAt") VALUES ('u1','S','s@x.in','STUDENT',NOW());
      INSERT INTO "Order" ("id","orderNumber","userId","productType","originalAmount","taxableAmount","finalAmount","idempotencyKey","updatedAt")
      VALUES ('o1','ORD-1','u1','COURSE',100,100,100,'k1',NOW()), ('o2','ORD-2','u1','COURSE',100,100,100,'k2',NOW());
      INSERT INTO "Refund" ("id","orderId","requestedBy","reason","watchPercentage","status","updatedAt")
      VALUES ('r1','o1','u1','r',0,'REFUNDED',NOW()), ('r2','o2','u1','r',0,'REFUNDED',NOW());
      INSERT INTO "Invoice" ("id","invoiceNumber","orderId","recipientName","recipientState","taxableValue","totalAmount","pdfKey")
      VALUES ('inv1','MKAN/2026-27/INV-00001','o1','S','KA',100,100,'inv1.pdf'),
             ('inv2','MKAN/2026-27/INV-00002','o2','S','KA',100,100,'inv2.pdf');
      INSERT INTO "CreditNote" ("id","creditNoteNumber","invoiceId","refundAmount","taxAdjustment","pdfKey")
      VALUES ('cn1','MKAN/2026-27/CN-00002','inv1',100,0,'cn1.pdf'),
             ('cn2','MKAN/2026-27/CN-00007','inv2',100,0,'cn2.pdf');
    `);
    await db.exec(cnMigrationSql);
    const nextCn = await CommerceService.generateCreditNoteNumber({
      $queryRaw: async (strings) => (await db.query(strings.join(''))).rows,
    });
    assert.strictEqual(nextCn, 'MKAN/2026-27/CN-00008');
  });

  await test('2. [Real PGlite PostgreSQL] Concurrent credit-note allocations produce unique MKAN/2026-27/CN-XXXXX numbers', async () => {
    const db = new PGlite();
    await db.exec(initSql);
    await db.exec(cnMigrationSql);
    const pgAdapter = { $queryRaw: async (strings) => (await db.query(strings.join(''))).rows };
    const results = await Promise.all(
      Array.from({ length: 10 }, () => CommerceService.generateCreditNoteNumber(pgAdapter))
    );
    assert.strictEqual(new Set(results).size, 10);
    for (const r of results) {
      assert.match(r, /^MKAN\/2026-27\/CN-\d{5}$/);
    }
  });

  await test('3. [Real PGlite PostgreSQL] Rolled-back transaction advances sequence safely without duplicate credit notes', async () => {
    const db = new PGlite();
    await db.exec(initSql);
    await db.exec(cnMigrationSql);
    const pgAdapter = { $queryRaw: async (strings) => (await db.query(strings.join(''))).rows };
    await db.exec('BEGIN');
    const cnRolledBack = await CommerceService.generateCreditNoteNumber(pgAdapter);
    await db.exec('ROLLBACK');
    const cnAfter = await CommerceService.generateCreditNoteNumber(pgAdapter);
    assert.strictEqual(cnRolledBack, 'MKAN/2026-27/CN-00001');
    assert.strictEqual(cnAfter, 'MKAN/2026-27/CN-00002');
  });

  await test('4. [Real PGlite PostgreSQL] Missing credit_note_number_seq fails transaction safely with zero partial writes', async () => {
    const db = new PGlite();
    await db.exec(initSql);
    const pgAdapter = { $queryRaw: async (strings) => (await db.query(strings.join(''))).rows };
    await assert.rejects(() => CommerceService.generateCreditNoteNumber(pgAdapter));
    const countRes = await db.query('SELECT COUNT(*)::int AS c FROM "CreditNote"');
    assert.strictEqual(countRes.rows[0].c, 0);
  });

  await test('5. [Mocked Route] Cashfree replay error mapping returns 504 on timeout and 502 on API/invalid response', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    global.fetch = async (_url, init) => {
      const sent = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          cf_order_id: 'cf_replay_err_1',
          order_id: sent.order_id,
          payment_session_id: 'session_replay_err_1',
          order_status: 'ACTIVE',
          order_amount: 1499,
          order_currency: 'INR',
        }),
      };
    };

    const createRes = await createOrderHandler.POST(
      makeJsonRequest(
        { productType: 'COURSE', productId: 'course-d9a5-1', paymentMode: 'CASHFREE' },
        { 'x-idempotency-key': 'replay-err-key-1' }
      )
    );
    assert.strictEqual(createRes.status, 200);

    // Timeout during replay status lookup -> 504
    process.env.CASHFREE_TIMEOUT_MS = '120';
    global.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    const timeoutReplay = await createOrderHandler.POST(
      makeJsonRequest(
        { productType: 'COURSE', productId: 'course-d9a5-1', paymentMode: 'CASHFREE' },
        { 'x-idempotency-key': 'replay-err-key-1' }
      )
    );
    delete process.env.CASHFREE_TIMEOUT_MS;
    assert.strictEqual(timeoutReplay.status, 504);

    // Gateway 500 during replay status lookup -> 502
    global.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
    const apiErrReplay = await createOrderHandler.POST(
      makeJsonRequest(
        { productType: 'COURSE', productId: 'course-d9a5-1', paymentMode: 'CASHFREE' },
        { 'x-idempotency-key': 'replay-err-key-1' }
      )
    );
    assert.strictEqual(apiErrReplay.status, 502);

    // Network/invalid response during replay -> 502
    global.fetch = async () => {
      throw new Error('ECONNRESET');
    };
    const netErrReplay = await createOrderHandler.POST(
      makeJsonRequest(
        { productType: 'COURSE', productId: 'course-d9a5-1', paymentMode: 'CASHFREE' },
        { 'x-idempotency-key': 'replay-err-key-1' }
      )
    );
    assert.strictEqual(netErrReplay.status, 502);
  });

  await test('6. [Mocked Route] Manual UPI initial-launch flow: create -> UTR submit -> VERIFICATION_PENDING -> duplicate UTR blocked -> Super Admin approve', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    const createRes = await createOrderHandler.POST(
      makeJsonRequest({ productType: 'COURSE', productId: 'course-d9a5-1' })
    );
    const created = await createRes.json();
    assert.strictEqual(createRes.status, 200);
    assert.strictEqual(created.paymentMode, 'MANUAL_UPI');
    assert.strictEqual(created.upiConfig.upiId, 'academy@upi');
    assert.strictEqual(created.upiConfig.qrImageUrl, '/qr/upi.png');

    const utrRes = await submitUpiProofHandler.POST(
      makeJsonRequest({ orderNumber: created.orderNumber, utrNumber: 'UTR998877665544' })
    );
    assert.strictEqual(utrRes.status, 200);
    assert.strictEqual(store.orders[0].status, 'VERIFICATION_PENDING');
    assert.strictEqual(store.entitlements.length, 0);

    // Duplicate UTR / resubmission blocked
    const dupUtrRes = await submitUpiProofHandler.POST(
      makeJsonRequest({ orderNumber: created.orderNumber, utrNumber: 'UTR998877665544' })
    );
    assert.strictEqual(dupUtrRes.status, 409);

    // Super Admin approves
    setAuthUser(USERS.superAdmin1);
    const approveRes = await upiVerifyHandler.POST(
      makeJsonRequest({ action: 'APPROVE' }),
      { params: { id: store.orders[0].id } }
    );
    assert.strictEqual(approveRes.status, 200);
    assert.strictEqual(store.orders[0].status, 'SUCCESSFUL');
    assert.strictEqual(store.entitlements.length, 1);
    assert.strictEqual(store.invoices.length, 1);

    // Duplicate admin approval cannot duplicate fulfillment (idempotent 200)
    const dupApproveRes = await upiVerifyHandler.POST(
      makeJsonRequest({ action: 'APPROVE' }),
      { params: { id: store.orders[0].id } }
    );
    assert.strictEqual(dupApproveRes.status, 200);
    assert.strictEqual(store.entitlements.length, 1);
    assert.strictEqual(store.invoices.length, 1);
  });

  console.log(`\nPhase D.9A.5 Test Summary: ${passed}/${passed + failed} passed\n`);
  if (failed > 0) process.exit(1);
})();
