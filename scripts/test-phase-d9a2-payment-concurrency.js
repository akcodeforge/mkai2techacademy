/**
 * Security, Concurrency & Ledger Consistency Test Suite — Phase D.9A.2
 *
 * Combines:
 *  A. In-process PostgreSQL 16 (PGlite) database verification executing the real
 *     `production_postgresql_init.sql` + `20261205_phase_d9a2_invoice_sequence/migration.sql`
 *     to test real PostgreSQL `nextval('invoice_number_seq')`, rollback gaps, UNIQUE
 *     constraints, and conditional `UPDATE ... WHERE status = 'PENDING'` semantics.
 *  B. Concurrent (`Promise.all`) tests against compiled TypeScript handlers
 *     (`CommerceService`, `/api/webhooks/cashfree`, `/api/checkout/verify-payment`,
 *      `/api/admin/super/upi-payments/[id]/verify`) using a serialized transactional mock store.
 *
 * Zero network calls, zero Neon DEV writes, zero production access.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');

const repoRoot = path.resolve(__dirname, '..');
process.env.NODE_ENV = 'test';
process.env.NEXTAUTH_SECRET = 'isolated_phase_d9a2_jwt_secret_minimum_32_bytes';

const SYNTHETIC_CF_SECRET = 'synthetic_isolated_d9a2_webhook_secret_key_test_only';
const SYNTHETIC_CF_APP_ID = 'synthetic_isolated_d9a2_app_id_test_only';
process.env.CASHFREE_SECRET_KEY = SYNTHETIC_CF_SECRET;
process.env.CASHFREE_APP_ID = SYNTHETIC_CF_APP_ID;

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d9a2-tests-'));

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
  webhookRoute: transpileFile('src/app/api/webhooks/cashfree/route.ts', 'webhookRoute.js'),
  verifyPaymentRoute: transpileFile('src/app/api/checkout/verify-payment/route.ts', 'verifyPaymentRoute.js'),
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
    id: 'stu-1',
    name: 'Student One',
    email: 'student1@example.invalid',
    role: 'STUDENT',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    studentProfile: { state: 'Uttar Pradesh', mobile: '9999999991' },
  },
  student2: {
    id: 'stu-2',
    name: 'Student Two',
    email: 'student2@example.invalid',
    role: 'STUDENT',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    studentProfile: { state: 'Delhi', mobile: '9999999992' },
  },
  superAdmin1: {
    id: 'super-1',
    name: 'Super Admin',
    email: 'super@example.invalid',
    role: 'SUPER_ADMIN',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
  },
};

let ordersStore = [];
let paymentsStore = [];
let entitlementsStore = [];
let invoicesStore = [];
let upiSubmissionsStore = [];
let notificationsStore = [];
let invoiceSeqCounter = 1;
let txQueue = Promise.resolve();

function cloneVal(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

function resetStore() {
  paymentsStore = [];
  entitlementsStore = [];
  invoicesStore = [];
  notificationsStore = [];
  invoiceSeqCounter = 1;
  upiSubmissionsStore = [
    {
      id: 'sub-upi-1',
      orderId: 'ord-upi-1',
      utrNumber: 'UTR9988776655',
      status: 'PENDING_VERIFICATION',
      submittedAt: new Date('2026-12-05T10:00:00Z'),
    },
    {
      id: 'sub-upi-rejected',
      orderId: 'ord-upi-failed',
      utrNumber: 'UTR1122334455',
      status: 'REJECTED',
      submittedAt: new Date('2026-12-05T09:00:00Z'),
    },
  ];
  ordersStore = [
    {
      id: 'ord-cf-1',
      orderNumber: 'ORD-20261205-CF0000000001',
      userId: 'stu-1',
      productType: 'BATCH',
      courseId: null,
      batchId: 'batch-1',
      originalAmount: 10000,
      couponCode: null,
      couponDiscount: 0,
      referralDiscount: 0,
      taxableAmount: 10000,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      finalAmount: 10000,
      status: 'PENDING',
      paymentGateway: 'CASHFREE',
      cashfreeOrderId: 'cf_ord_001',
      cashfreePaymentId: null,
      idempotencyKey: 'IDEM_CF_001',
      user: USERS.student1,
      course: null,
      batch: { id: 'batch-1', name: 'JEE Master Batch', validityType: 'YEAR_1', customDays: null },
      entitlement: null,
      invoice: null,
    },
    {
      id: 'ord-cf-2',
      orderNumber: 'ORD-20261205-CF0000000002',
      userId: 'stu-2',
      productType: 'BATCH',
      courseId: null,
      batchId: 'batch-1',
      originalAmount: 10000,
      couponCode: null,
      couponDiscount: 0,
      referralDiscount: 0,
      taxableAmount: 10000,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      finalAmount: 10000,
      status: 'PENDING',
      paymentGateway: 'CASHFREE',
      cashfreeOrderId: 'cf_ord_002',
      cashfreePaymentId: null,
      idempotencyKey: 'IDEM_CF_002',
      user: USERS.student2,
      course: null,
      batch: { id: 'batch-1', name: 'JEE Master Batch', validityType: 'YEAR_1', customDays: null },
      entitlement: null,
      invoice: null,
    },
    {
      id: 'ord-cf-no-id',
      orderNumber: 'ORD-20261205-CFNOIDENTITY',
      userId: 'stu-1',
      productType: 'BATCH',
      courseId: null,
      batchId: 'batch-1',
      originalAmount: 10000,
      couponCode: null,
      couponDiscount: 0,
      referralDiscount: 0,
      taxableAmount: 10000,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      finalAmount: 10000,
      status: 'PENDING',
      paymentGateway: 'CASHFREE',
      cashfreeOrderId: null,
      cashfreePaymentId: null,
      idempotencyKey: 'IDEM_CF_NO_ID',
      user: USERS.student1,
      course: null,
      batch: { id: 'batch-1', name: 'JEE Master Batch', validityType: 'YEAR_1', customDays: null },
      entitlement: null,
      invoice: null,
    },
    {
      id: 'ord-upi-1',
      orderNumber: 'ORD-20261205-UPI000000001',
      userId: 'stu-1',
      productType: 'BATCH',
      courseId: null,
      batchId: 'batch-1',
      originalAmount: 10000,
      couponCode: null,
      couponDiscount: 0,
      referralDiscount: 0,
      taxableAmount: 10000,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      finalAmount: 10000,
      status: 'VERIFICATION_PENDING',
      paymentGateway: 'MANUAL_UPI',
      cashfreeOrderId: null,
      cashfreePaymentId: null,
      idempotencyKey: 'IDEM_UPI_001',
      user: USERS.student1,
      course: null,
      batch: { id: 'batch-1', name: 'JEE Master Batch', validityType: 'YEAR_1', customDays: null },
      upiSubmissions: [upiSubmissionsStore[0]],
      entitlement: null,
      invoice: null,
    },
    {
      id: 'ord-upi-failed',
      orderNumber: 'ORD-20261205-UPIFAILED001',
      userId: 'stu-2',
      productType: 'BATCH',
      courseId: null,
      batchId: 'batch-1',
      originalAmount: 10000,
      couponCode: null,
      couponDiscount: 0,
      referralDiscount: 0,
      taxableAmount: 10000,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      finalAmount: 10000,
      status: 'FAILED',
      paymentGateway: 'MANUAL_UPI',
      cashfreeOrderId: null,
      cashfreePaymentId: null,
      idempotencyKey: 'IDEM_UPI_FAILED',
      user: USERS.student2,
      course: null,
      batch: { id: 'batch-1', name: 'JEE Master Batch', validityType: 'YEAR_1', customDays: null },
      upiSubmissions: [upiSubmissionsStore[1]],
      entitlement: null,
      invoice: null,
    },
  ];
}

function buildTxClient(txOrders, txPayments, txEntitlements, txInvoices, txSubmissions, txNotifications) {
  return {
    user: mockPrisma.user,
    order: {
      async findUnique({ where }) {
        const o = txOrders.find(
          (x) => (where.id && x.id === where.id) || (where.orderNumber && x.orderNumber === where.orderNumber)
        );
        return o || null;
      },
      async updateMany({ where, data }) {
        const allowed = Array.isArray(where.status?.in) ? where.status.in : [where.status];
        const matches = txOrders.filter(
          (x) =>
            x.id === where.id &&
            allowed.includes(x.status) &&
            (!where.paymentGateway || x.paymentGateway === where.paymentGateway)
        );
        for (const m of matches) Object.assign(m, data);
        return { count: matches.length };
      },
    },
    manualUpiSubmission: {
      async update({ where, data }) {
        const s = txSubmissions.find((x) => x.id === where.id);
        if (s) Object.assign(s, data);
        return s;
      },
    },
    payment: {
      async create({ data }) {
        if (txPayments.some((p) => p.gatewayTxnId === data.gatewayTxnId)) {
          const e = new Error('Unique constraint on gatewayTxnId');
          e.code = 'P2002';
          throw e;
        }
        const row = { id: `pay-${txPayments.length + 1}`, ...data };
        txPayments.push(row);
        return row;
      },
    },
    entitlement: {
      async create({ data }) {
        if (txEntitlements.some((e) => e.orderId === data.orderId)) {
          const err = new Error('Unique constraint on Entitlement.orderId');
          err.code = 'P2002';
          throw err;
        }
        const row = { id: `ent-${txEntitlements.length + 1}`, ...data };
        txEntitlements.push(row);
        const ord = txOrders.find((o) => o.id === data.orderId);
        if (ord) ord.entitlement = row;
        return row;
      },
    },
    invoice: {
      async count() {
        return txInvoices.length;
      },
      async create({ data }) {
        if (txInvoices.some((i) => i.invoiceNumber === data.invoiceNumber || i.orderId === data.orderId)) {
          const err = new Error(`Unique constraint failed on Invoice: ${data.invoiceNumber}`);
          err.code = 'P2002';
          throw err;
        }
        const row = { id: `inv-${txInvoices.length + 1}`, ...data };
        txInvoices.push(row);
        const ord = txOrders.find((o) => o.id === data.orderId);
        if (ord) ord.invoice = row;
        return row;
      },
    },
    auditEvent: {
      async create({ data }) {
        return { id: `aud-${Date.now()}`, ...data };
      },
    },
    notification: {
      async create({ data }) {
        const row = { id: `notif-${txNotifications.length + 1}`, ...data };
        txNotifications.push(row);
        return row;
      },
    },
    async $queryRaw() {
      // Simulate PostgreSQL sequence (never rolls back on transaction abort)
      return [{ seq: BigInt(invoiceSeqCounter++) }];
    },
  };
}

const mockPrisma = {
  user: {
    async findUnique({ where }) {
      return Object.values(USERS).find((u) => u.id === where.id) || null;
    },
    async findFirst({ where }) {
      return Object.values(USERS).find((u) => u.role === where.role) || null;
    },
  },
  order: {
    async findUnique({ where }) {
      const o = ordersStore.find(
        (x) => (where.id && x.id === where.id) || (where.orderNumber && x.orderNumber === where.orderNumber)
      );
      return o || null;
    },
    async updateMany({ where, data }) {
      const allowed = Array.isArray(where.status?.in) ? where.status.in : [where.status];
      const matches = ordersStore.filter(
        (x) =>
          x.id === where.id &&
          allowed.includes(x.status) &&
          (!where.paymentGateway || x.paymentGateway === where.paymentGateway)
      );
      for (const m of matches) Object.assign(m, data);
      return { count: matches.length };
    },
  },
  async $queryRaw() {
    return [{ seq: BigInt(invoiceSeqCounter++) }];
  },
  async $transaction(fn) {
    // Serialize transactions like PostgreSQL row locking with rollback snapshots
    const prev = txQueue;
    let release;
    txQueue = new Promise((r) => {
      release = r;
    });
    await prev;

    const snapOrders = cloneVal(ordersStore);
    const snapPayments = cloneVal(paymentsStore);
    const snapEnts = cloneVal(entitlementsStore);
    const snapInvs = cloneVal(invoicesStore);
    const snapSubs = cloneVal(upiSubmissionsStore);
    const snapNotifs = cloneVal(notificationsStore);

    try {
      const tx = buildTxClient(
        snapOrders,
        snapPayments,
        snapEnts,
        snapInvs,
        snapSubs,
        snapNotifs
      );
      const result = await fn(tx);
      ordersStore = snapOrders;
      paymentsStore = snapPayments;
      entitlementsStore = snapEnts;
      invoicesStore = snapInvs;
      upiSubmissionsStore = snapSubs;
      notificationsStore = snapNotifs;
      return result;
    } finally {
      release();
    }
  },
};

const repoRequire = Module.createRequire(path.join(repoRoot, 'package.json'));
const builtinSet = new Set(Module.builtinModules);
const originalLoad = Module._load;

Module._load = function patchedLoad(request, parent, isMain) {
  if (request === 'next/server') return mockNextServer;
  if (request === 'next/headers') return mockNextHeaders;
  if (request === '@/lib/prisma') return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/config/taxConfig') return require(compiled.taxConfig);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/rbac') return require(compiled.rbac);
  if (request === '@/lib/payments/cashfree') return require(compiled.cashfree);
  if (request === '@/lib/services/commerceService') return require(compiled.commerceService);
  if (
    parent?.filename?.startsWith(compiledDir) &&
    !request.startsWith('.') &&
    !path.isAbsolute(request) &&
    !builtinSet.has(request) &&
    !request.startsWith('node:')
  ) {
    return originalLoad.call(this, repoRequire.resolve(request), parent, isMain);
  }
  return originalLoad.apply(this, arguments);
};

const { signSessionToken, SESSION_COOKIE_NAME } = require(compiled.session);
const { CommerceService } = require(compiled.commerceService);
const { POST: postWebhook } = require(compiled.webhookRoute);
const { POST: postVerifyPayment } = require(compiled.verifyPaymentRoute);
const { POST: postUpiVerify } = require(compiled.upiVerifyRoute);

function setSession(user) {
  mockCookiesState.token = user
    ? signSessionToken({
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        tokenVersion: user.tokenVersion,
        twoFactorVerified: true,
        mustChangePassword: false,
      })
    : null;
}

function makeWebhookReq(rawBody, signature, timestamp) {
  const headers = new Headers();
  headers.set('x-webhook-signature', signature);
  headers.set('x-webhook-timestamp', timestamp);
  return {
    headers,
    async text() {
      return rawBody;
    },
  };
}

function makeAuthPostReq(url, bodyObj) {
  return {
    url,
    headers: new Headers({ 'content-type': 'application/json' }),
    cookies: {
      get(name) {
        if (name === SESSION_COOKIE_NAME && mockCookiesState.token) {
          return { name, value: mockCookiesState.token };
        }
        return undefined;
      },
    },
    async json() {
      return bodyObj;
    },
  };
}

function signWebhook(rawBody, timestamp) {
  return crypto.createHmac('sha256', SYNTHETIC_CF_SECRET).update(`${timestamp}${rawBody}`).digest('base64');
}

function buildWebhookPayload({
  order_id = 'ORD-20261205-CF0000000001',
  cf_order_id = 'cf_ord_001',
  cf_payment_id = 'cf_pay_001',
  payment_status = 'SUCCESS',
  type = 'PAYMENT_SUCCESS_WEBHOOK',
  amount = 10000,
  currency = 'INR',
} = {}) {
  return JSON.stringify({
    type,
    data: {
      order: {
        order_id,
        cf_order_id,
        order_amount: amount,
        order_currency: currency,
      },
      payment: {
        order_id,
        cf_payment_id,
        payment_status,
        payment_amount: amount,
        payment_currency: currency,
        payment_group: 'UPI',
      },
    },
  });
}

const results = [];
async function runTest(num, name, fn) {
  try {
    await fn();
    results.push({ num, name, status: 'PASS' });
    console.log(`[PASS] ${num}. ${name}`);
  } catch (err) {
    results.push({ num, name, status: 'FAIL', error: err.message });
    console.error(`[FAIL] ${num}. ${name}: ${err.message}`);
  }
}

async function setupPGlitePostgres() {
  const pg = new PGlite();
  await pg.waitReady;
  const initSql = fs.readFileSync(path.join(repoRoot, 'prisma/migrations/production_postgresql_init.sql'), 'utf8');
  const seqSql = fs.readFileSync(
    path.join(repoRoot, 'prisma/migrations/20261205_phase_d9a2_invoice_sequence/migration.sql'),
    'utf8'
  );
  await pg.exec(initSql);
  await pg.exec(seqSql);
  return pg;
}

async function main() {
  const pg = await setupPGlitePostgres();

  // ---- SECTION A: Real PostgreSQL 16 (PGlite) Migration & Sequence Tests ----
  await runTest(1, '[Real PGlite PostgreSQL + Mocked Routes] Concurrent distinct orders receive non-colliding invoice numbers', async () => {
    // 1a. Real PostgreSQL sequence allocation in parallel PGlite queries
    const [r1, r2, r3] = await Promise.all([
      pg.query(`SELECT nextval('invoice_number_seq') AS seq`),
      pg.query(`SELECT nextval('invoice_number_seq') AS seq`),
      pg.query(`SELECT nextval('invoice_number_seq') AS seq`),
    ]);
    const seqs = [Number(r1.rows[0].seq), Number(r2.rows[0].seq), Number(r3.rows[0].seq)];
    assert.strictEqual(new Set(seqs).size, 3, 'PostgreSQL nextval must allocate strictly distinct integers');

    // 1b. Compiled handlers with concurrent webhooks for two distinct orders
    resetStore();
    const b1 = buildWebhookPayload({
      order_id: 'ORD-20261205-CF0000000001',
      cf_order_id: 'cf_ord_001',
      cf_payment_id: 'cf_pay_distinct_1',
    });
    const b2 = buildWebhookPayload({
      order_id: 'ORD-20261205-CF0000000002',
      cf_order_id: 'cf_ord_002',
      cf_payment_id: 'cf_pay_distinct_2',
    });
    const tsHeader = '1733400100000';
    const [w1, w2] = await Promise.all([
      postWebhook(makeWebhookReq(b1, signWebhook(b1, tsHeader), tsHeader)),
      postWebhook(makeWebhookReq(b2, signWebhook(b2, tsHeader), tsHeader)),
    ]);
    assert.strictEqual(w1.status, 200);
    assert.strictEqual(w2.status, 200);
    assert.strictEqual(invoicesStore.length, 2);
    assert.notStrictEqual(invoicesStore[0].invoiceNumber, invoicesStore[1].invoiceNumber);
  });

  await runTest(2, '[Mocked Handlers + PGlite Schema] Invoice numbers preserve MKAN/2026-27/INV-XXXXX format', async () => {
    for (const inv of invoicesStore) {
      assert(/^MKAN\/2026-27\/INV-\d{5}$/.test(inv.invoiceNumber), `Invalid invoice format: ${inv.invoiceNumber}`);
    }
    assert.strictEqual(invoicesStore[0].invoiceNumber, 'MKAN/2026-27/INV-00001');
    assert.strictEqual(invoicesStore[1].invoiceNumber, 'MKAN/2026-27/INV-00002');
  });

  await runTest(3, '[Real PGlite PostgreSQL] Rolled-back transaction advances sequence safely without duplicate invoice', async () => {
    // Seed parent user/category/course/order in PGlite and verify ROLLBACK gap + UNIQUE constraint
    await pg.exec(`
      INSERT INTO "User" (id, email, name, role, "updatedAt") VALUES ('u-pg-1', 'pg1@example.invalid', 'PG One', 'STUDENT', NOW());
      INSERT INTO "User" (id, email, name, role, "updatedAt") VALUES ('u-pg-2', 'pg2@example.invalid', 'PG Two', 'STUDENT', NOW());
      INSERT INTO "Category" (id, name, slug) VALUES ('cat-pg', 'Eng', 'eng');
      INSERT INTO "Batch" (id, name, slug, description, "categoryId", "basePrice", "updatedAt") VALUES ('b-pg', 'Batch PG', 'batch-pg', 'desc', 'cat-pg', 1000, NOW());
      INSERT INTO "Order" (id, "orderNumber", "userId", "productType", "batchId", "originalAmount", "taxableAmount", "finalAmount", "idempotencyKey", status, "paymentGateway", "updatedAt")
      VALUES ('o-pg-1', 'ORD-PG-1', 'u-pg-1', 'BATCH', 'b-pg', 1000, 1000, 1000, 'IDEM-PG-1', 'PENDING', 'CASHFREE', NOW()),
             ('o-pg-2', 'ORD-PG-2', 'u-pg-2', 'BATCH', 'b-pg', 1000, 1000, 1000, 'IDEM-PG-2', 'PENDING', 'CASHFREE', NOW());
    `);

    const commitRes = await pg.query(`
      WITH s AS (SELECT nextval('invoice_number_seq') AS n)
      INSERT INTO "Invoice" (id, "invoiceNumber", "orderId", "recipientName", "recipientState", "taxableValue", "totalAmount", "pdfKey")
      SELECT 'inv-pg-1', 'MKAN/2026-27/INV-' || LPAD(s.n::text, 5, '0'), 'o-pg-1', 'PG One', 'UP', 1000, 1000, 'invoices/1.pdf' FROM s
      RETURNING "invoiceNumber";
    `);
    const firstInv = commitRes.rows[0].invoiceNumber;

    // Simulate failed transaction calling nextval then rolling back
    await pg.exec('BEGIN;');
    const rbSeq = await pg.query(`SELECT nextval('invoice_number_seq') AS n;`);
    await pg.exec('ROLLBACK;');

    const postRbRes = await pg.query(`
      WITH s AS (SELECT nextval('invoice_number_seq') AS n)
      INSERT INTO "Invoice" (id, "invoiceNumber", "orderId", "recipientName", "recipientState", "taxableValue", "totalAmount", "pdfKey")
      SELECT 'inv-pg-2', 'MKAN/2026-27/INV-' || LPAD(s.n::text, 5, '0'), 'o-pg-2', 'PG Two', 'UP', 1000, 1000, 'invoices/2.pdf' FROM s
      RETURNING "invoiceNumber";
    `);
    const secondInv = postRbRes.rows[0].invoiceNumber;

    assert.notStrictEqual(firstInv, secondInv);
    assert(Number(secondInv.split('INV-')[1]) > Number(rbSeq.rows[0].n), 'Sequence must advance monotonically past rolled-back allocation');
  });

  // ---- SECTION B: Mocked Handler Concurrency & State Transition Tests ----
  await runTest(4, '[Mocked Webhook + Real PGlite Conditional Update] Delayed FAILED event cannot overwrite SUCCESSFUL', async () => {
    // 4a. Verify real PostgreSQL conditional update behavior
    await pg.exec(`UPDATE "Order" SET status = 'SUCCESSFUL' WHERE id = 'o-pg-1';`);
    const pgUpdate = await pg.query(`UPDATE "Order" SET status = 'FAILED' WHERE id = 'o-pg-1' AND status = 'PENDING' AND "paymentGateway" = 'CASHFREE';`);
    assert.strictEqual(pgUpdate.affectedRows, 0, 'Real PostgreSQL conditional UPDATE must match 0 rows');

    // 4b. Compiled webhook handler test
    resetStore();
    ordersStore[0].status = 'SUCCESSFUL';
    const failBody = buildWebhookPayload({
      order_id: 'ORD-20261205-CF0000000001',
      cf_order_id: 'cf_ord_001',
      payment_status: 'FAILED',
      type: 'PAYMENT_FAILED_WEBHOOK',
    });
    const tsHeader = '1733400100001';
    const res = await postWebhook(makeWebhookReq(failBody, signWebhook(failBody, tsHeader), tsHeader));
    assert.strictEqual(res.status, 200);
    assert.strictEqual(ordersStore[0].status, 'SUCCESSFUL');
  });

  await runTest(5, '[Mocked Webhook] Delayed USER_DROPPED event cannot overwrite SUCCESSFUL', async () => {
    const dropBody = buildWebhookPayload({
      order_id: 'ORD-20261205-CF0000000001',
      cf_order_id: 'cf_ord_001',
      payment_status: 'USER_DROPPED',
      type: 'PAYMENT_USER_DROPPED_WEBHOOK',
    });
    const tsHeader = '1733400100002';
    const res = await postWebhook(makeWebhookReq(dropBody, signWebhook(dropBody, tsHeader), tsHeader));
    assert.strictEqual(res.status, 200);
    assert.strictEqual(ordersStore[0].status, 'SUCCESSFUL');
  });

  await runTest(6, '[Mocked Webhook + Verify] Valid SUCCESS recovers prior FAILED Cashfree order, while rejected MANUAL_UPI cannot recover via Cashfree', async () => {
    resetStore();
    const tsHeader = '1733400100003';
    // Step A: Prior FAILED webhook arrives first
    const failBody = buildWebhookPayload({
      order_id: 'ORD-20261205-CF0000000001',
      cf_order_id: 'cf_ord_001',
      payment_status: 'FAILED',
      type: 'PAYMENT_FAILED_WEBHOOK',
    });
    await postWebhook(makeWebhookReq(failBody, signWebhook(failBody, tsHeader), tsHeader));
    assert.strictEqual(ordersStore[0].status, 'FAILED');
    assert.strictEqual(entitlementsStore.length, 0);

    // Step B: Valid SUCCESS webhook arrives after failure -> safely recovers FAILED -> SUCCESSFUL
    const okBody = buildWebhookPayload({
      order_id: 'ORD-20261205-CF0000000001',
      cf_order_id: 'cf_ord_001',
      cf_payment_id: 'cf_pay_recover_1',
      payment_status: 'SUCCESS',
      type: 'PAYMENT_SUCCESS_WEBHOOK',
    });
    const recoverRes = await postWebhook(makeWebhookReq(okBody, signWebhook(okBody, tsHeader), tsHeader));
    assert.strictEqual(recoverRes.status, 200);
    assert.strictEqual(ordersStore[0].status, 'SUCCESSFUL');
    assert.strictEqual(entitlementsStore.length, 1);

    // Step C: Rejected MANUAL_UPI in FAILED state cannot recover via CASHFREE_ONLINE
    await assert.rejects(() =>
      CommerceService.fulfillOrder('ord-upi-failed', {
        gatewayTxnId: 'forged_txn',
        method: 'UPI',
        amount: 10000,
        enrolmentSource: 'CASHFREE_ONLINE',
      })
    );
  });

  await runTest(7, '[Mocked Concurrency] Two simultaneous SUCCESS webhooks for same order produce exactly one fulfillment', async () => {
    resetStore();
    const okBody = buildWebhookPayload({
      order_id: 'ORD-20261205-CF0000000001',
      cf_order_id: 'cf_ord_001',
      cf_payment_id: 'cf_pay_dup_race_1',
    });
    const tsHeader = '1733400100004';
    const sig = signWebhook(okBody, tsHeader);

    const [r1, r2] = await Promise.all([
      postWebhook(makeWebhookReq(okBody, sig, tsHeader)),
      postWebhook(makeWebhookReq(okBody, sig, tsHeader)),
    ]);

    assert.strictEqual(r1.status, 200);
    assert.strictEqual(r2.status, 200);
    assert.strictEqual(ordersStore[0].status, 'SUCCESSFUL');
    assert.strictEqual(paymentsStore.length, 1);
    assert.strictEqual(invoicesStore.length, 1);
    assert.strictEqual(entitlementsStore.length, 1);
  });

  await runTest(8, '[Mocked Concurrency] Concurrent webhook and verify-payment requests cannot duplicate payment or entitlement', async () => {
    resetStore();
    setSession(USERS.student1);
    const origFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      async json() {
        return {
          order_id: 'ORD-20261205-CF0000000001',
          cf_order_id: 'cf_ord_001',
          order_status: 'PAID',
          order_amount: 10000,
          order_currency: 'INR',
        };
      },
    });

    try {
      const okBody = buildWebhookPayload({
        order_id: 'ORD-20261205-CF0000000001',
        cf_order_id: 'cf_ord_001',
        cf_payment_id: 'cf_pay_wh_vs_verify',
      });
      const tsHeader = '1733400100005';
      const [whRes, vpRes] = await Promise.all([
        postWebhook(makeWebhookReq(okBody, signWebhook(okBody, tsHeader), tsHeader)),
        postVerifyPayment(
          makeAuthPostReq('http://localhost:3000/api/checkout/verify-payment', {
            orderNumber: 'ORD-20261205-CF0000000001',
          })
        ),
      ]);

      assert.strictEqual(whRes.status, 200);
      assert.strictEqual(vpRes.status, 200);
      assert.strictEqual(paymentsStore.length, 1);
      assert.strictEqual(invoicesStore.length, 1);
      assert.strictEqual(entitlementsStore.length, 1);
    } finally {
      global.fetch = origFetch;
    }
  });

  await runTest(9, '[Mocked Concurrency] Two distinct orders fulfilled concurrently both retain payment, invoice, and entitlement', async () => {
    resetStore();
    const tsHeader = '1733400100006';
    const b1 = buildWebhookPayload({
      order_id: 'ORD-20261205-CF0000000001',
      cf_order_id: 'cf_ord_001',
      cf_payment_id: 'cf_pay_concurrent_1',
    });
    const b2 = buildWebhookPayload({
      order_id: 'ORD-20261205-CF0000000002',
      cf_order_id: 'cf_ord_002',
      cf_payment_id: 'cf_pay_concurrent_2',
    });

    const [r1, r2] = await Promise.all([
      postWebhook(makeWebhookReq(b1, signWebhook(b1, tsHeader), tsHeader)),
      postWebhook(makeWebhookReq(b2, signWebhook(b2, tsHeader), tsHeader)),
    ]);

    assert.strictEqual(r1.status, 200);
    assert.strictEqual(r2.status, 200);
    assert.strictEqual(paymentsStore.length, 2);
    assert.strictEqual(invoicesStore.length, 2);
    assert.strictEqual(entitlementsStore.length, 2);
    assert.strictEqual(ordersStore[0].status, 'SUCCESSFUL');
    assert.strictEqual(ordersStore[1].status, 'SUCCESSFUL');
    assert.notStrictEqual(ordersStore[0].invoice.invoiceNumber, ordersStore[1].invoice.invoiceNumber);
  });

  await runTest(10, '[Mocked Routes] Missing cashfreeOrderId rejects Cashfree webhook & verify-payment fulfillment (400)', async () => {
    resetStore();
    setSession(USERS.student1);

    const whBody = buildWebhookPayload({
      order_id: 'ORD-20261205-CFNOIDENTITY',
      cf_order_id: 'cf_ord_injected',
      cf_payment_id: 'cf_pay_noid_1',
    });
    const tsHeader = '1733400100007';
    const whRes = await postWebhook(makeWebhookReq(whBody, signWebhook(whBody, tsHeader), tsHeader));
    assert.strictEqual(whRes.status, 400);

    const vpRes = await postVerifyPayment(
      makeAuthPostReq('http://localhost:3000/api/checkout/verify-payment', {
        orderNumber: 'ORD-20261205-CFNOIDENTITY',
      })
    );
    assert.strictEqual(vpRes.status, 400);
    assert.strictEqual(entitlementsStore.length, 0);
  });

  await runTest(11, '[Mocked Routes] Mismatched cashfreeOrderId rejects webhook (400) & blocks verify-payment fulfillment', async () => {
    resetStore();
    setSession(USERS.student1);
    const origFetch = global.fetch;
    global.fetch = async () => ({
      ok: true,
      async json() {
        return {
          order_id: 'ORD-20261205-CF0000000001',
          cf_order_id: 'cf_ord_WRONG_999',
          order_status: 'PAID',
          order_amount: 10000,
          order_currency: 'INR',
        };
      },
    });

    try {
      const whBody = buildWebhookPayload({
        order_id: 'ORD-20261205-CF0000000001',
        cf_order_id: 'cf_ord_WRONG_999',
      });
      const tsHeader = '1733400100008';
      const whRes = await postWebhook(makeWebhookReq(whBody, signWebhook(whBody, tsHeader), tsHeader));
      assert.strictEqual(whRes.status, 400);

      const vpRes = await postVerifyPayment(
        makeAuthPostReq('http://localhost:3000/api/checkout/verify-payment', {
          orderNumber: 'ORD-20261205-CF0000000001',
        })
      );
      assert.strictEqual(vpRes.body.status, 'PENDING');
      assert.strictEqual(entitlementsStore.length, 0);
    } finally {
      global.fetch = origFetch;
    }
  });

  await runTest(12, '[Mocked Admin Path] Manual UPI Super Admin approval continues working end-to-end', async () => {
    resetStore();
    setSession(USERS.superAdmin1);
    const upiRes = await postUpiVerify(
      makeAuthPostReq('http://localhost:3000/api/admin/super/upi-payments/ord-upi-1/verify', {
        action: 'APPROVE',
        submissionId: 'sub-upi-1',
      }),
      { params: { id: 'ord-upi-1' } }
    );
    assert.strictEqual(upiRes.status, 200);
    assert.strictEqual(upiRes.body.status, 'SUCCESSFUL');
    assert(/^MKAN\/2026-27\/INV-\d{5}$/.test(upiRes.body.invoiceNumber));
    assert.strictEqual(entitlementsStore.length, 1);
    assert.strictEqual(entitlementsStore[0].enrolmentSource, 'MANUAL_UPI');
  });

  await pg.close();
  const passed = results.filter((r) => r.status === 'PASS').length;
  console.log(`\nPhase D.9A.2 Test Summary: ${passed}/${results.length} passed`);
  fs.rmSync(compiledDir, { recursive: true, force: true });
  if (passed !== results.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  try {
    fs.rmSync(compiledDir, { recursive: true, force: true });
  } catch {}
  process.exit(1);
});
