/**
 * Payment Lifecycle Integration Test Suite — Phase D.9A.3
 * Cashfree Order Creation & Payment Lifecycle Integration
 *
 * Clearly labeled scope:
 * - Executes against compiled TypeScript production handlers (`create-order`,
 *   `verify-payment`, `webhooks/cashfree`, `upi-payments/[id]/verify`,
 *   `CashfreeService`, `CommerceService`) with an in-memory serialized
 *   transactional Prisma mock and mocked `global.fetch` HTTP responses.
 * - Zero real Cashfree sandbox/production API calls and zero Neon DB writes.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
process.env.NODE_ENV = 'test';
process.env.NEXTAUTH_SECRET = 'isolated_phase_d9a3_jwt_secret_minimum_32_bytes';
process.env.CASHFREE_APP_ID = 'TEST_APP_ID_D9A3';
process.env.CASHFREE_SECRET_KEY = 'test_secret_key_d9a3_minimum_32_bytes';
process.env.CASHFREE_BASE_URL = 'https://sandbox.cashfree.com/pg';
process.env.CASHFREE_API_VERSION = '2023-08-01';
delete process.env.CASHFREE_ALLOW_DEV_MOCK;

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d9a3-tests-'));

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
  createOrderRoute: transpileFile('src/app/api/checkout/create-order/route.ts', 'createOrderRoute.js'),
  verifyPaymentRoute: transpileFile('src/app/api/checkout/verify-payment/route.ts', 'verifyPaymentRoute.js'),
  webhookRoute: transpileFile('src/app/api/webhooks/cashfree/route.ts', 'webhookRoute.js'),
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
    id: 'stu-d9a3-1',
    name: 'Lifecycle Student',
    fullName: 'Lifecycle Student',
    email: 'lifecycle.student@example.invalid',
    role: 'STUDENT',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    twoFactorVerified: false,
    twoFactorEnabled: false,
  },
  superAdmin1: {
    id: 'adm-d9a3-1',
    name: 'Lifecycle Super Admin',
    fullName: 'Lifecycle Super Admin',
    email: 'super.admin@example.invalid',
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
let dbLock = Promise.resolve();

function nextId(prefix) {
  return `${prefix}-${seqId++}`;
}

const store = {
  courses: [
    {
      id: 'course-d9a3-1',
      title: 'Full-Stack Security Engineering',
      isPublished: true,
      basePrice: 1499,
      discountedPrice: 999,
      validityType: 'YEAR_1',
      customDays: null,
    },
  ],
  batches: [],
  studentProfiles: [
    {
      id: 'sp-1',
      userId: USERS.student1.id,
      mobile: '9876543210',
      state: 'Karnataka',
      city: 'Bengaluru',
      addressLine: '123 Tech Park',
      pincode: '560001',
      referredById: null,
    },
  ],
  paymentSettings: [
    {
      id: 'default',
      isManualUpiEnabled: true,
      upiId: 'academy@upi',
      displayName: 'M KAI2 TECH ACADEMY',
      qrImageUrl: null,
      studentInstructions: 'Pay exact amount via UPI and submit UTR.',
      supportContact: 'support@example.invalid',
    },
  ],
  orders: [],
  payments: [],
  invoices: [],
  entitlements: [],
  rewardLedgers: [],
  notifications: [],
  manualUpiSubmissions: [],
  auditEvents: [],
};

function resetStore() {
  seqId = 1;
  invoiceSeq = 0;
  store.orders = [];
  store.payments = [];
  store.invoices = [];
  store.entitlements = [];
  store.rewardLedgers = [];
  store.notifications = [];
  store.manualUpiSubmissions = [];
  store.auditEvents = [];
}

function matchesWhere(row, where) {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
      if ('in' in v) {
        if (!v.in.includes(row[k])) return false;
      } else if ('gt' in v) {
        if (!(new Date(row[k]) > new Date(v.gt))) return false;
      } else {
        if (row[k] !== v) return false;
      }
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
  const client = {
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
    course: {
      findUnique: async ({ where }) => currentStore.courses.find((c) => c.id === where.id) || null,
    },
    batch: {
      findUnique: async ({ where }) => currentStore.batches.find((b) => b.id === where.id) || null,
    },
    studentProfile: {
      findUnique: async ({ where }) =>
        currentStore.studentProfiles.find((sp) => sp.userId === where.userId) || null,
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const sp of currentStore.studentProfiles) {
          if (matchesWhere(sp, where)) {
            Object.assign(sp, data);
            count++;
          }
        }
        return { count };
      },
    },
    paymentSetting: {
      findUnique: async ({ where }) =>
        currentStore.paymentSettings.find((p) => p.id === where.id) || null,
    },
    coupon: {
      findUnique: async () => null,
      update: async () => ({}),
    },
    rewardLedger: {
      findMany: async () => [],
      create: async ({ data }) => {
        const rec = { id: nextId('rl'), ...data };
        currentStore.rewardLedgers.push(rec);
        return rec;
      },
    },
    order: {
      findUnique: async ({ where, include }) => {
        let found = null;
        if (where.id) found = currentStore.orders.find((o) => o.id === where.id);
        else if (where.orderNumber) found = currentStore.orders.find((o) => o.orderNumber === where.orderNumber);
        else if (where.idempotencyKey)
          found = currentStore.orders.find((o) => o.idempotencyKey === where.idempotencyKey);
        else if (where.cashfreeOrderId)
          found = currentStore.orders.find((o) => o.cashfreeOrderId === where.cashfreeOrderId);
        if (!found) return null;
        return include ? attachOrderRelations(found) : { ...found };
      },
      findFirst: async ({ where }) => {
        const found = currentStore.orders.find((o) => matchesWhere(o, where));
        return found ? { ...found } : null;
      },
      create: async ({ data }) => {
        if (currentStore.orders.some((o) => o.orderNumber === data.orderNumber)) {
          const err = new Error('Unique constraint failed on orderNumber');
          err.code = 'P2002';
          err.meta = { target: ['orderNumber'] };
          throw err;
        }
        if (currentStore.orders.some((o) => o.idempotencyKey === data.idempotencyKey)) {
          const err = new Error('Unique constraint failed on idempotencyKey');
          err.code = 'P2002';
          err.meta = { target: ['idempotencyKey'] };
          throw err;
        }
        const rec = {
          id: nextId('ord'),
          cashfreeOrderId: null,
          cashfreePaymentId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        currentStore.orders.push(rec);
        return { ...rec };
      },
      update: async ({ where, data }) => {
        const o = currentStore.orders.find((x) => x.id === where.id);
        if (!o) throw new Error('Order not found');
        Object.assign(o, data, { updatedAt: new Date() });
        return { ...o };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const o of currentStore.orders) {
          if (matchesWhere(o, where)) {
            if (data.cashfreeOrderId) {
              const dup = currentStore.orders.find(
                (other) => other.id !== o.id && other.cashfreeOrderId === data.cashfreeOrderId
              );
              if (dup) {
                const err = new Error('Unique constraint failed on cashfreeOrderId');
                err.code = 'P2002';
                err.meta = { target: ['cashfreeOrderId'] };
                throw err;
              }
            }
            Object.assign(o, data, { updatedAt: new Date() });
            count++;
          }
        }
        return { count };
      },
    },
    payment: {
      findUnique: async ({ where }) =>
        currentStore.payments.find((p) => p.gatewayTxnId === where.gatewayTxnId) || null,
      create: async ({ data }) => {
        if (currentStore.payments.some((p) => p.gatewayTxnId === data.gatewayTxnId)) {
          const err = new Error('Unique constraint failed on gatewayTxnId');
          err.code = 'P2002';
          throw err;
        }
        const rec = { id: nextId('pay'), receivedAt: new Date(), ...data };
        currentStore.payments.push(rec);
        return rec;
      },
    },
    invoice: {
      findUnique: async ({ where }) =>
        currentStore.invoices.find((i) => i.orderId === where.orderId) || null,
      create: async ({ data }) => {
        if (currentStore.invoices.some((i) => i.invoiceNumber === data.invoiceNumber || i.orderId === data.orderId)) {
          const err = new Error('Unique constraint failed on invoice');
          err.code = 'P2002';
          throw err;
        }
        const rec = { id: nextId('inv'), issuedAt: new Date(), ...data };
        currentStore.invoices.push(rec);
        return rec;
      },
      count: async () => currentStore.invoices.length,
    },
    entitlement: {
      findFirst: async ({ where }) =>
        currentStore.entitlements.find((e) => matchesWhere(e, where)) || null,
      findUnique: async ({ where }) =>
        currentStore.entitlements.find((e) => e.orderId === where.orderId) || null,
      create: async ({ data }) => {
        if (data.orderId && currentStore.entitlements.some((e) => e.orderId === data.orderId)) {
          const err = new Error('Unique constraint failed on entitlement.orderId');
          err.code = 'P2002';
          throw err;
        }
        const rec = { id: nextId('ent'), isActive: true, createdAt: new Date(), ...data };
        currentStore.entitlements.push(rec);
        return rec;
      },
    },
    manualUpiSubmission: {
      update: async ({ where, data }) => {
        const s = currentStore.manualUpiSubmissions.find((x) => x.id === where.id);
        if (s) Object.assign(s, data);
        return s;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const s of currentStore.manualUpiSubmissions) {
          if (matchesWhere(s, where)) {
            Object.assign(s, data);
            count++;
          }
        }
        return { count };
      },
    },
    notification: {
      create: async ({ data }) => {
        const rec = { id: nextId('notif'), ...data };
        currentStore.notifications.push(rec);
        return rec;
      },
    },
    auditEvent: {
      create: async ({ data }) => {
        const rec = { id: nextId('aud'), ...data };
        currentStore.auditEvents.push(rec);
        return rec;
      },
    },
    $transaction: async (fn) => {
      const run = async () => {
        const snapshot = structuredClone(currentStore);
        const txClient = makePrismaClient(currentStore);
        try {
          return await fn(txClient);
        } catch (err) {
          Object.assign(currentStore, snapshot);
          throw err;
        }
      };
      const next = dbLock.then(run, run);
      dbLock = next.catch(() => {});
      return next;
    },
  };
  return client;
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
  if (!request.startsWith('.') && !request.startsWith('@/') && !path.isAbsolute(request)) {
    try {
      return originalLoad.call(this, require.resolve(request, { paths: [repoRoot] }), parent, isMain);
    } catch {
      // fall through for built-ins
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { signSessionToken } = require(compiled.session);
const { CashfreeService } = require(compiled.cashfree);
const createOrderHandler = require(compiled.createOrderRoute);
const verifyPaymentHandler = require(compiled.verifyPaymentRoute);
const webhookHandler = require(compiled.webhookRoute);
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
  const normalizedHeaders = {};
  for (const [k, v] of Object.entries(headersObj)) {
    normalizedHeaders[k.toLowerCase()] = v;
  }
  return {
    cookies: {
      get: (name) =>
        name === 'mkan2_session' && mockCookiesState.token
          ? { name, value: mockCookiesState.token }
          : undefined,
    },
    headers: {
      get: (name) => normalizedHeaders[name.toLowerCase()] ?? null,
    },
    json: async () => bodyObj,
  };
}

function makeRawWebhookRequest(payloadObj, signatureOverride = null, timestampOverride = null) {
  const rawBody = JSON.stringify(payloadObj);
  const timestamp = timestampOverride ?? String(Date.now());
  const signature =
    signatureOverride !== null
      ? signatureOverride
      : CashfreeService.generateTestWebhookSignature(rawBody, timestamp);
  return {
    headers: {
      get: (name) => {
        const lower = name.toLowerCase();
        if (lower === 'x-webhook-signature') return signature;
        if (lower === 'x-webhook-timestamp') return timestamp;
        return null;
      },
    },
    text: async () => rawBody,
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
  console.log('\n=== Phase D.9A.3 Payment Lifecycle Integration Tests (Mocked HTTP + In-Memory Store) ===\n');

  await test('1. Cashfree order creation succeeds, persists cf_order_id, returns paymentSessionId, and ignores client tampering', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    let capturedPayload = null;
    global.fetch = async (url, init) => {
      assert.strictEqual(url, 'https://sandbox.cashfree.com/pg/orders');
      assert.strictEqual(init.headers['x-api-version'], '2023-08-01');
      capturedPayload = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          cf_order_id: 'cf_ord_live_1001',
          order_id: capturedPayload.order_id,
          payment_session_id: 'session_tok_live_1001',
          order_status: 'ACTIVE',
          order_amount: 999,
          order_currency: 'INR',
        }),
      };
    };

    const res = await createOrderHandler.POST(
      makeJsonRequest({
        productType: 'COURSE',
        productId: 'course-d9a3-1',
        paymentMode: 'CASHFREE',
        // Adversarial client tampering fields that must be ignored:
        finalAmount: 1,
        orderAmount: 1,
        orderCurrency: 'USD',
        status: 'SUCCESSFUL',
        cashfreeOrderId: 'cf_evil_override',
        paymentGateway: 'MANUAL_ADMIN',
      })
    );

    const body = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.paymentMode, 'CASHFREE');
    assert.strictEqual(body.currency, 'INR');
    assert.strictEqual(body.amountPaise, 99900);
    assert.strictEqual(body.pricing.finalAmount, 999);
    assert.strictEqual(body.cashfreeOrderId, 'cf_ord_live_1001');
    assert.strictEqual(body.paymentSessionId, 'session_tok_live_1001');
    assert.strictEqual(capturedPayload.order_amount, 999);
    assert.strictEqual(capturedPayload.order_currency, 'INR');

    assert.strictEqual(store.orders.length, 1);
    assert.strictEqual(store.orders[0].paymentGateway, 'CASHFREE');
    assert.strictEqual(store.orders[0].status, 'PENDING');
    assert.strictEqual(store.orders[0].cashfreeOrderId, 'cf_ord_live_1001');
    assert.strictEqual(Number(store.orders[0].finalAmount), 999);
  });

  await test('2. Provider response validation rejects missing cf_order_id, mismatched order_id, missing session, amount/currency mismatch, and malformed JSON without leaving orphaned PENDING orders', async () => {
    const badResponses = [
      { label: 'missing cf_order_id', resp: { ok: true, status: 200, json: async () => ({ order_id: 'X', payment_session_id: 's', order_amount: 999 }) } },
      { label: 'mismatched order_id', resp: { ok: true, status: 200, json: async () => ({ cf_order_id: 'cf1', order_id: 'WRONG_ORD', payment_session_id: 's', order_amount: 999 }) } },
      { label: 'missing payment_session_id', resp: { ok: true, status: 200, json: async () => ({ cf_order_id: 'cf1', payment_session_id: '', order_amount: 999 }) } },
      { label: 'amount mismatch', resp: { ok: true, status: 200, json: async () => ({ cf_order_id: 'cf1', payment_session_id: 's', order_amount: 500 }) } },
      { label: 'non-INR currency', resp: { ok: true, status: 200, json: async () => ({ cf_order_id: 'cf1', payment_session_id: 's', order_amount: 999, order_currency: 'USD' }) } },
      { label: 'malformed JSON', resp: { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token'); } } },
    ];

    for (const tc of badResponses) {
      resetStore();
      setAuthUser(USERS.student1);

      global.fetch = async (_url, init) => {
        const sent = JSON.parse(init.body);
        if (tc.label === 'missing cf_order_id' || tc.label === 'missing payment_session_id' || tc.label === 'amount mismatch' || tc.label === 'non-INR currency') {
          const data = await tc.resp.json();
          data.order_id = sent.order_id;
          return { ok: true, status: 200, json: async () => data };
        }
        return tc.resp;
      };

      const res = await createOrderHandler.POST(
        makeJsonRequest({
          productType: 'COURSE',
          productId: 'course-d9a3-1',
          paymentMode: 'CASHFREE',
        })
      );
      assert.strictEqual(res.status, 502, `Expected 502 for ${tc.label}`);
      assert.strictEqual(store.orders.length, 1);
      assert.strictEqual(store.orders[0].status, 'FAILED', `Order must not remain PENDING for ${tc.label}`);
      assert.strictEqual(store.orders[0].cashfreeOrderId, null);
    }
  });

  await test('3. Cashfree API HTTP failure (500) and timeout (504) fail safely and mark uninitialized order FAILED', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    global.fetch = async () => ({
      ok: false,
      status: 500,
      json: async () => ({ message: 'Internal Error' }),
    });

    const failRes = await createOrderHandler.POST(
      makeJsonRequest({ productType: 'COURSE', productId: 'course-d9a3-1', paymentMode: 'CASHFREE' })
    );
    assert.strictEqual(failRes.status, 502);
    assert.strictEqual(store.orders[0].status, 'FAILED');
    assert.strictEqual(store.orders[0].cashfreeOrderId, null);

    // Timeout simulation
    resetStore();
    process.env.CASHFREE_TIMEOUT_MS = '120';
    global.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const err = new Error('The operation was aborted.');
          err.name = 'AbortError';
          reject(err);
        });
      });

    const timeoutRes = await createOrderHandler.POST(
      makeJsonRequest({ productType: 'COURSE', productId: 'course-d9a3-1', paymentMode: 'CASHFREE' })
    );
    delete process.env.CASHFREE_TIMEOUT_MS;
    assert.strictEqual(timeoutRes.status, 504);
    assert.strictEqual(store.orders[0].status, 'FAILED');
    assert.strictEqual(store.orders[0].cashfreeOrderId, null);
  });

  await test('4. Idempotency key retry and concurrent duplicate order-creation requests reuse the exact same Cashfree order', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    let createCalls = 0;
    let statusCalls = 0;
    let createdOrderNumber = null;

    global.fetch = async (url, init) => {
      if (init.method === 'POST') {
        createCalls++;
        const sent = JSON.parse(init.body);
        createdOrderNumber = sent.order_id;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            cf_order_id: 'cf_idem_1001',
            order_id: sent.order_id,
            payment_session_id: 'session_idem_1001',
            order_status: 'ACTIVE',
            order_amount: 999,
            order_currency: 'INR',
          }),
        };
      }
      statusCalls++;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          cf_order_id: 'cf_idem_1001',
          order_id: createdOrderNumber,
          payment_session_id: 'session_idem_1001',
          order_status: 'ACTIVE',
          order_amount: 999,
          order_currency: 'INR',
        }),
      };
    };

    const req1 = makeJsonRequest(
      { productType: 'COURSE', productId: 'course-d9a3-1', paymentMode: 'CASHFREE' },
      { 'x-idempotency-key': 'retry-key-abc-123' }
    );
    const req2 = makeJsonRequest(
      { productType: 'COURSE', productId: 'course-d9a3-1', paymentMode: 'CASHFREE' },
      { 'x-idempotency-key': 'retry-key-abc-123' }
    );

    const [r1, r2] = await Promise.all([createOrderHandler.POST(req1), createOrderHandler.POST(req2)]);
    const b1 = await r1.json();
    const b2 = await r2.json();

    assert.strictEqual(r1.status, 200);
    assert.strictEqual(r2.status, 200);
    assert.strictEqual(store.orders.length, 1);
    assert.strictEqual(createCalls, 1);
    assert.strictEqual(b1.orderNumber, b2.orderNumber);
    assert.strictEqual(b1.cashfreeOrderId, 'cf_idem_1001');
    assert.strictEqual(b2.cashfreeOrderId, 'cf_idem_1001');
    assert.strictEqual(b2.paymentSessionId, 'session_idem_1001');

    // Explicit sequential retry
    const r3 = await createOrderHandler.POST(
      makeJsonRequest(
        { productType: 'COURSE', productId: 'course-d9a3-1', paymentMode: 'CASHFREE' },
        { 'x-idempotency-key': 'retry-key-abc-123' }
      )
    );
    const b3 = await r3.json();
    assert.strictEqual(r3.status, 200);
    assert.strictEqual(b3.idempotentReplay, true);
    assert.strictEqual(store.orders.length, 1);
    assert.strictEqual(createCalls, 1);
    assert.ok(statusCalls >= 1);
  });

  await test('5. Full lifecycle: Cashfree order creation -> signed webhook fulfillment -> duplicate webhook idempotency -> delayed failure ignored', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    global.fetch = async (_url, init) => {
      const sent = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          cf_order_id: 'cf_life_2001',
          order_id: sent.order_id,
          payment_session_id: 'session_life_2001',
          order_status: 'ACTIVE',
          order_amount: 999,
          order_currency: 'INR',
        }),
      };
    };

    const createRes = await createOrderHandler.POST(
      makeJsonRequest({ productType: 'COURSE', productId: 'course-d9a3-1', paymentMode: 'CASHFREE' })
    );
    const created = await createRes.json();
    assert.strictEqual(createRes.status, 200);

    const successPayload = {
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: {
          order_id: created.orderNumber,
          cf_order_id: created.cashfreeOrderId,
          order_amount: 999,
          order_currency: 'INR',
        },
        payment: {
          cf_payment_id: 'pay_cf_2001',
          payment_status: 'SUCCESS',
          payment_amount: 999,
          payment_currency: 'INR',
          payment_method: { upi: {} },
        },
      },
    };

    const wh1 = await webhookHandler.POST(makeRawWebhookRequest(successPayload));
    assert.strictEqual(wh1.status, 200);
    assert.strictEqual(store.orders[0].status, 'SUCCESSFUL');
    assert.strictEqual(store.payments.length, 1);
    assert.strictEqual(store.invoices.length, 1);
    assert.strictEqual(store.entitlements.length, 1);

    // Duplicate webhook
    const wh2 = await webhookHandler.POST(makeRawWebhookRequest(successPayload));
    assert.strictEqual(wh2.status, 200);
    assert.strictEqual(store.payments.length, 1);
    assert.strictEqual(store.invoices.length, 1);
    assert.strictEqual(store.entitlements.length, 1);

    // Delayed failure webhook after success
    const delayedFailRes = await webhookHandler.POST(
      makeRawWebhookRequest({
        type: 'PAYMENT_FAILED_WEBHOOK',
        data: {
          order: {
            order_id: created.orderNumber,
            cf_order_id: created.cashfreeOrderId,
          },
          payment: {
            cf_payment_id: 'pay_cf_2001_fail',
            payment_status: 'FAILED',
          },
        },
      })
    );
    assert.strictEqual(delayedFailRes.status, 200);
    assert.strictEqual(store.orders[0].status, 'SUCCESSFUL');
  });

  await test('6. Cashfree order creation -> verify-payment fulfillment + concurrent webhook/verify race creates zero duplicates', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    global.fetch = async (url, init) => {
      if (init.method === 'POST') {
        const sent = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            cf_order_id: 'cf_race_3001',
            order_id: sent.order_id,
            payment_session_id: 'session_race_3001',
            order_status: 'ACTIVE',
            order_amount: 999,
            order_currency: 'INR',
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          cf_order_id: 'cf_race_3001',
          order_id: store.orders[0].orderNumber,
          order_status: 'PAID',
          order_amount: 999,
          order_currency: 'INR',
          cf_payment_id: 'pay_race_3001',
        }),
      };
    };

    const createRes = await createOrderHandler.POST(
      makeJsonRequest({ productType: 'COURSE', productId: 'course-d9a3-1', paymentMode: 'CASHFREE' })
    );
    const created = await createRes.json();

    const whPayload = {
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: {
          order_id: created.orderNumber,
          cf_order_id: created.cashfreeOrderId,
          order_amount: 999,
          order_currency: 'INR',
        },
        payment: {
          cf_payment_id: 'pay_race_3001',
          payment_status: 'SUCCESS',
          payment_amount: 999,
          payment_currency: 'INR',
          payment_method: { card: {} },
        },
      },
    };

    const [whRes, verifyRes] = await Promise.all([
      webhookHandler.POST(makeRawWebhookRequest(whPayload)),
      verifyPaymentHandler.POST(makeJsonRequest({ orderNumber: created.orderNumber })),
    ]);

    assert.strictEqual(whRes.status, 200);
    assert.strictEqual(verifyRes.status, 200);
    assert.strictEqual(store.orders[0].status, 'SUCCESSFUL');
    assert.strictEqual(store.payments.length, 1);
    assert.strictEqual(store.invoices.length, 1);
    assert.strictEqual(store.entitlements.length, 1);
  });

  await test('7. Failure followed by legitimate success recovers cleanly (FAILED -> SUCCESSFUL)', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    global.fetch = async (url, init) => {
      if (init.method === 'POST') {
        const sent = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            cf_order_id: 'cf_rec_4001',
            order_id: sent.order_id,
            payment_session_id: 'session_rec_4001',
            order_status: 'ACTIVE',
            order_amount: 999,
            order_currency: 'INR',
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          cf_order_id: 'cf_rec_4001',
          order_id: store.orders[0].orderNumber,
          order_status: 'PAID',
          order_amount: 999,
          order_currency: 'INR',
          cf_payment_id: 'pay_rec_4001',
        }),
      };
    };

    const createRes = await createOrderHandler.POST(
      makeJsonRequest({ productType: 'COURSE', productId: 'course-d9a3-1', paymentMode: 'CASHFREE' })
    );
    const created = await createRes.json();

    const failWh = await webhookHandler.POST(
      makeRawWebhookRequest({
        type: 'PAYMENT_FAILED_WEBHOOK',
        data: {
          order: { order_id: created.orderNumber, cf_order_id: created.cashfreeOrderId },
          payment: { cf_payment_id: 'pay_fail_4001', payment_status: 'FAILED' },
        },
      })
    );
    assert.strictEqual(failWh.status, 200);
    assert.strictEqual(store.orders[0].status, 'FAILED');

    const verifyRes = await verifyPaymentHandler.POST(
      makeJsonRequest({ orderNumber: created.orderNumber })
    );
    assert.strictEqual(verifyRes.status, 200);
    assert.strictEqual(store.orders[0].status, 'SUCCESSFUL');
    assert.strictEqual(store.entitlements.length, 1);
  });

  await test('8. Incorrect amount, non-INR currency, missing or mismatched cashfreeOrderId are rejected', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    global.fetch = async (_url, init) => {
      const sent = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          cf_order_id: 'cf_guard_5001',
          order_id: sent.order_id,
          payment_session_id: 'session_guard_5001',
          order_status: 'ACTIVE',
          order_amount: 999,
          order_currency: 'INR',
        }),
      };
    };

    const createRes = await createOrderHandler.POST(
      makeJsonRequest({ productType: 'COURSE', productId: 'course-d9a3-1', paymentMode: 'CASHFREE' })
    );
    const created = await createRes.json();

    // Webhook wrong amount
    const badAmtWh = await webhookHandler.POST(
      makeRawWebhookRequest({
        type: 'PAYMENT_SUCCESS_WEBHOOK',
        data: {
          order: { order_id: created.orderNumber, cf_order_id: 'cf_guard_5001', order_amount: 100, order_currency: 'INR' },
          payment: { cf_payment_id: 'pay_bad_amt', payment_status: 'SUCCESS', payment_amount: 100, payment_currency: 'INR' },
        },
      })
    );
    assert.strictEqual(badAmtWh.status, 400);

    // Webhook wrong currency
    const badCurrWh = await webhookHandler.POST(
      makeRawWebhookRequest({
        type: 'PAYMENT_SUCCESS_WEBHOOK',
        data: {
          order: { order_id: created.orderNumber, cf_order_id: 'cf_guard_5001', order_amount: 999, order_currency: 'USD' },
          payment: { cf_payment_id: 'pay_bad_curr', payment_status: 'SUCCESS', payment_amount: 999, payment_currency: 'USD' },
        },
      })
    );
    assert.strictEqual(badCurrWh.status, 400);

    // Webhook mismatched cf_order_id
    const badCfIdWh = await webhookHandler.POST(
      makeRawWebhookRequest({
        type: 'PAYMENT_SUCCESS_WEBHOOK',
        data: {
          order: { order_id: created.orderNumber, cf_order_id: 'cf_WRONG_ID', order_amount: 999, order_currency: 'INR' },
          payment: { cf_payment_id: 'pay_bad_cfid', payment_status: 'SUCCESS', payment_amount: 999, payment_currency: 'INR' },
        },
      })
    );
    assert.strictEqual(badCfIdWh.status, 400);

    // verify-payment mismatched cf_order_id
    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        cf_order_id: 'cf_WRONG_VERIFY',
        order_id: created.orderNumber,
        order_status: 'PAID',
        order_amount: 999,
        order_currency: 'INR',
      }),
    });
    const badVerify = await verifyPaymentHandler.POST(
      makeJsonRequest({ orderNumber: created.orderNumber })
    );
    const badVerifyBody = await badVerify.json();
    assert.strictEqual(badVerify.status, 200);
    assert.strictEqual(badVerifyBody.status, 'PENDING');
    assert.strictEqual(store.orders[0].status, 'PENDING');
    assert.strictEqual(store.entitlements.length, 0);

    // Missing (uninitialized) cashfreeOrderId rejected with 400 on both webhook and verify-payment
    store.orders[0].cashfreeOrderId = null;
    const missingCfWh = await webhookHandler.POST(
      makeRawWebhookRequest({
        type: 'PAYMENT_SUCCESS_WEBHOOK',
        data: {
          order: { order_id: created.orderNumber, cf_order_id: 'cf_guard_5001', order_amount: 999, order_currency: 'INR' },
          payment: { cf_payment_id: 'pay_missing_cf', payment_status: 'SUCCESS', payment_amount: 999, payment_currency: 'INR' },
        },
      })
    );
    assert.strictEqual(missingCfWh.status, 400);

    const missingCfVerify = await verifyPaymentHandler.POST(
      makeJsonRequest({ orderNumber: created.orderNumber })
    );
    assert.strictEqual(missingCfVerify.status, 400);
    assert.strictEqual(store.entitlements.length, 0);
    assert.strictEqual(store.orders[0].status, 'PENDING');
    assert.strictEqual(store.entitlements.length, 0);
  });

  await test('9. Manual UPI order creation (default mode) and Super Admin approval remain completely unaffected', async () => {
    resetStore();
    setAuthUser(USERS.student1);

    const upiCreateRes = await createOrderHandler.POST(
      makeJsonRequest({
        productType: 'COURSE',
        productId: 'course-d9a3-1',
      })
    );
    const upiBody = await upiCreateRes.json();
    assert.strictEqual(upiCreateRes.status, 200);
    assert.strictEqual(upiBody.paymentMode, 'MANUAL_UPI');
    assert.ok(upiBody.upiConfig && upiBody.upiConfig.upiId === 'academy@upi');
    assert.strictEqual(store.orders[0].paymentGateway, 'MANUAL_UPI');
    assert.strictEqual(store.orders[0].cashfreeOrderId, null);

    // Simulate student UTR submission -> VERIFICATION_PENDING
    store.orders[0].status = 'VERIFICATION_PENDING';
    store.manualUpiSubmissions.push({
      id: 'sub-d9a3-1',
      orderId: store.orders[0].id,
      utrNumber: 'UTR429012345678',
      status: 'PENDING_VERIFICATION',
    });

    // Cashfree webhook must reject Manual UPI order
    const crossWh = await webhookHandler.POST(
      makeRawWebhookRequest({
        type: 'PAYMENT_SUCCESS_WEBHOOK',
        data: {
          order: { order_id: upiBody.orderNumber, cf_order_id: 'cf_forged', order_amount: 999, order_currency: 'INR' },
          payment: { cf_payment_id: 'pay_forged', payment_status: 'SUCCESS', payment_amount: 999, payment_currency: 'INR' },
        },
      })
    );
    assert.strictEqual(crossWh.status, 400);
    assert.strictEqual(store.entitlements.length, 0);

    // Super Admin approves Manual UPI submission
    setAuthUser(USERS.superAdmin1);
    const adminRes = await upiVerifyHandler.POST(
      makeJsonRequest({ action: 'APPROVE' }),
      { params: { id: store.orders[0].id } }
    );
    assert.strictEqual(adminRes.status, 200);
    assert.strictEqual(store.orders[0].status, 'SUCCESSFUL');
    assert.strictEqual(store.entitlements.length, 1);
    assert.strictEqual(store.entitlements[0].enrolmentSource, 'MANUAL_UPI');
  });

  console.log(`\nPhase D.9A.3 Test Summary: ${passed}/${passed + failed} passed\n`);
  if (failed > 0) process.exit(1);
})();
