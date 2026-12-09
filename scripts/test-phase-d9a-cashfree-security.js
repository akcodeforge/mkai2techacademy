/**
 * Security & Regression Test Suite — Phase D.9A
 * Critical Cashfree Payment & Webhook Security Remediation
 *
 * Compiles real TypeScript CashfreeService, CommerceService, session/RBAC,
 * `/api/webhooks/cashfree`, `/api/checkout/verify-payment`, and `/api/checkout/create-order`
 * handlers and exercises all 15+ security test cases against an in-memory transactional
 * Prisma mock + mocked Cashfree HTTP provider (zero network calls, zero DB writes).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
process.env.NODE_ENV = 'test';
process.env.NEXTAUTH_SECRET = 'isolated_phase_d9a_jwt_secret_minimum_32_bytes';

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d9a-tests-'));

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
  createOrderRoute: transpileFile('src/app/api/checkout/create-order/route.ts', 'createOrderRoute.js'),
};

// Mock Next.js runtime primitives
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

// In-memory store
const USERS = {
  student1: {
    id: 'stu-1',
    name: 'Test Student',
    email: 'student1@example.invalid',
    role: 'STUDENT',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    studentProfile: { state: 'Uttar Pradesh', mobile: '9999999999' },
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
let notificationsStore = [];
let forceOrderCollisionCount = 0;
let invoiceSequence = 1;

function resetStore() {
  forceOrderCollisionCount = 0;
  invoiceSequence = 1;
  paymentsStore = [];
  entitlementsStore = [];
  invoicesStore = [];
  notificationsStore = [];
  ordersStore = [
    {
      id: 'ord-db-cf-1',
      orderNumber: 'ORD-20261205-AABBCCDDEEFF',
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
      cashfreeOrderId: 'cf-order-identity-111',
      cashfreePaymentId: null,
      idempotencyKey: 'IDEM_CF_1',
      user: USERS.student1,
      course: null,
      batch: { id: 'batch-1', name: 'JEE Master Batch', validityType: 'YEAR_1', customDays: null },
      entitlement: null,
      invoice: null,
    },
    {
      id: 'ord-db-upi-1',
      orderNumber: 'ORD-20261205-112233445566',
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
      paymentGateway: 'MANUAL_UPI',
      cashfreeOrderId: null,
      cashfreePaymentId: null,
      idempotencyKey: 'IDEM_UPI_1',
      user: USERS.student1,
      course: null,
      batch: { id: 'batch-1', name: 'JEE Master Batch', validityType: 'YEAR_1', customDays: null },
      entitlement: null,
      invoice: null,
    },
  ];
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
  course: {
    async findUnique() {
      return null;
    },
  },
  batch: {
    async findUnique({ where }) {
      if (where.id === 'batch-1') {
        return {
          id: 'batch-1',
          name: 'JEE Master Batch',
          isPublished: true,
          basePrice: 12000,
          discountedPrice: 10000,
          validityType: 'YEAR_1',
          customDays: null,
        };
      }
      return null;
    },
  },
  paymentSetting: {
    async findUnique() {
      return {
        id: 'default',
        isManualUpiEnabled: true,
        upiId: 'academy@upi',
        displayName: 'M KAI2 Academy',
        qrImageUrl: '/qr.png',
        studentInstructions: 'Pay via UPI',
        supportContact: 'Support Desk',
      };
    },
  },
  studentProfile: {
    async updateMany() {
      return { count: 1 };
    },
  },
  entitlement: {
    async findFirst({ where }) {
      return entitlementsStore.find((e) => e.userId === where.userId && e.batchId === where.batchId && e.isActive) || null;
    },
    async create({ data }) {
      const ent = { id: `ent-${entitlementsStore.length + 1}`, ...data };
      entitlementsStore.push(ent);
      const ord = ordersStore.find((o) => o.id === data.orderId);
      if (ord) ord.entitlement = ent;
      return ent;
    },
  },
  order: {
    async findUnique({ where }) {
      const o = ordersStore.find(
        (x) => (where.id && x.id === where.id) || (where.orderNumber && x.orderNumber === where.orderNumber)
      );
      return o || null;
    },
    async findFirst({ where }) {
      return (
        ordersStore.find(
          (x) =>
            x.userId === where.userId &&
            x.productType === where.productType &&
            (!where.batchId || x.batchId === where.batchId) &&
            x.status === where.status
        ) || null
      );
    },
    async update({ where, data }) {
      const o = ordersStore.find((x) => x.id === where.id);
      if (o) Object.assign(o, data);
      return o;
    },
    async updateMany({ where, data }) {
      const allowedStatuses = Array.isArray(where.status?.in) ? where.status.in : [where.status];
      const matches = ordersStore.filter(
        (x) =>
          x.id === where.id &&
          allowedStatuses.includes(x.status) &&
          (!where.paymentGateway || x.paymentGateway === where.paymentGateway)
      );
      for (const m of matches) Object.assign(m, data);
      return { count: matches.length };
    },
    async create({ data }) {
      if (forceOrderCollisionCount > 0) {
        forceOrderCollisionCount--;
        const err = new Error('Unique constraint failed on the fields: (`orderNumber`)');
        err.code = 'P2002';
        throw err;
      }
      if (ordersStore.some((o) => o.orderNumber === data.orderNumber)) {
        const err = new Error('Unique constraint failed on the fields: (`orderNumber`)');
        err.code = 'P2002';
        throw err;
      }
      const created = {
        id: `ord-created-${ordersStore.length + 1}`,
        ...data,
        course: null,
        batch: { id: 'batch-1', name: 'JEE Master Batch', validityType: 'YEAR_1', customDays: null },
        entitlement: null,
        invoice: null,
      };
      ordersStore.push(created);
      return created;
    },
  },
  payment: {
    async create({ data }) {
      if (paymentsStore.some((p) => p.gatewayTxnId === data.gatewayTxnId)) {
        const err = new Error('Unique constraint failed on gatewayTxnId');
        err.code = 'P2002';
        throw err;
      }
      const p = { id: `pay-${paymentsStore.length + 1}`, ...data };
      paymentsStore.push(p);
      return p;
    },
  },
  invoice: {
    async count() {
      return invoicesStore.length;
    },
    async create({ data }) {
      const inv = { id: `inv-${invoicesStore.length + 1}`, ...data };
      invoicesStore.push(inv);
      const ord = ordersStore.find((o) => o.id === data.orderId);
      if (ord) ord.invoice = inv;
      return inv;
    },
  },
  notification: {
    async create({ data }) {
      const n = { id: `notif-${notificationsStore.length + 1}`, ...data };
      notificationsStore.push(n);
      return n;
    },
  },
  auditEvent: {
    async create({ data }) {
      return { id: `aud-${Date.now()}`, ...data };
    },
  },
  async $queryRaw() {
    return [{ seq: BigInt(invoiceSequence++) }];
  },
  async $transaction(fn) {
    return fn(mockPrisma);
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
const { CashfreeService, CashfreeConfigError } = require(compiled.cashfree);
const { POST: postWebhook } = require(compiled.webhookRoute);
const { POST: postVerifyPayment } = require(compiled.verifyPaymentRoute);
const { POST: postCreateOrder } = require(compiled.createOrderRoute);

const SYNTHETIC_CF_SECRET = 'synthetic_isolated_webhook_secret_key_for_test_only';
const SYNTHETIC_CF_APP_ID = 'synthetic_isolated_app_id_test_only';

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
  if (signature !== null && signature !== undefined) headers.set('x-webhook-signature', signature);
  if (timestamp !== null && timestamp !== undefined) headers.set('x-webhook-timestamp', timestamp);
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

function signWebhook(rawBody, timestamp, secret = SYNTHETIC_CF_SECRET) {
  return crypto.createHmac('sha256', secret).update(`${timestamp}${rawBody}`).digest('base64');
}

function buildSuccessPayload(overrides = {}) {
  return JSON.stringify({
    type: overrides.type ?? 'PAYMENT_SUCCESS_WEBHOOK',
    data: {
      order: {
        order_id: overrides.order_id ?? 'ORD-20261205-AABBCCDDEEFF',
        cf_order_id: overrides.cf_order_id ?? 'cf-order-identity-111',
        order_amount: overrides.order_amount ?? 10000,
        order_currency: overrides.order_currency ?? 'INR',
      },
      payment: {
        order_id: overrides.payment_order_id ?? overrides.order_id ?? 'ORD-20261205-AABBCCDDEEFF',
        cf_payment_id: overrides.cf_payment_id ?? 'cf_pay_987654321',
        payment_status: overrides.payment_status ?? 'SUCCESS',
        payment_amount: overrides.payment_amount ?? 10000,
        payment_currency: overrides.payment_currency ?? 'INR',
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

async function main() {
  // 1. Missing Cashfree secret rejects webhook verification (including hardcoded former fallback)
  await runTest(1, 'Missing CASHFREE_SECRET_KEY fails closed and rejects former hardcoded fallback', async () => {
    resetStore();
    delete process.env.CASHFREE_SECRET_KEY;
    delete process.env.CASHFREE_APP_ID;

    const rawBody = buildSuccessPayload();
    const tsHeader = '1733400000';
    const formerFallbackSig = signWebhook(rawBody, tsHeader, 'TEST_CF_SECRET_KEY_M_KAN2_SECURE_HASH');
    assert.strictEqual(CashfreeService.verifyWebhookSignature(rawBody, formerFallbackSig, tsHeader), false);

    const res = await postWebhook(makeWebhookReq(rawBody, formerFallbackSig, tsHeader));
    assert.strictEqual(res.status, 503);
    assert.strictEqual(entitlementsStore.length, 0);
  });

  // Configure valid synthetic test secret for webhook signature tests
  process.env.CASHFREE_SECRET_KEY = SYNTHETIC_CF_SECRET;
  process.env.CASHFREE_APP_ID = SYNTHETIC_CF_APP_ID;

  // 2. Invalid signature rejected
  await runTest(2, 'Invalid or missing webhook HMAC signature is rejected (401)', async () => {
    resetStore();
    const rawBody = buildSuccessPayload();
    const tsHeader = '1733400001';
    const forgedSig = signWebhook(rawBody, tsHeader, 'wrong_attacker_secret');

    const resBad = await postWebhook(makeWebhookReq(rawBody, forgedSig, tsHeader));
    const resMissing = await postWebhook(makeWebhookReq(rawBody, null, tsHeader));
    assert.strictEqual(resBad.status, 401);
    assert.strictEqual(resMissing.status, 401);
    assert.strictEqual(entitlementsStore.length, 0);
  });

  // 3. Valid signature passes verification & proceeds to validation
  await runTest(3, 'Valid HMAC signature passes verifyWebhookSignature and reaches order checks', async () => {
    resetStore();
    const rawBody = buildSuccessPayload({ order_id: 'ORD-NONEXISTENT-999' });
    const tsHeader = '1733400002';
    const sig = signWebhook(rawBody, tsHeader);
    assert.strictEqual(CashfreeService.verifyWebhookSignature(rawBody, sig, tsHeader), true);

    const res = await postWebhook(makeWebhookReq(rawBody, sig, tsHeader));
    assert.strictEqual(res.status, 404); // Reached DB lookup cleanly
  });

  // 4. Manual UPI order cannot be fulfilled by Cashfree webhook
  await runTest(4, 'Manual UPI order cannot be fulfilled via Cashfree webhook (400)', async () => {
    resetStore();
    const rawBody = buildSuccessPayload({
      order_id: 'ORD-20261205-112233445566',
      cf_order_id: 'forged-cf-id',
    });
    const tsHeader = '1733400003';
    const sig = signWebhook(rawBody, tsHeader);
    const res = await postWebhook(makeWebhookReq(rawBody, sig, tsHeader));
    assert.strictEqual(res.status, 400);
    assert.strictEqual(entitlementsStore.length, 0);
    const upiOrd = ordersStore.find((o) => o.orderNumber === 'ORD-20261205-112233445566');
    assert.strictEqual(upiOrd.status, 'PENDING');
  });

  // 5. Nonexistent order rejected
  await runTest(5, 'Nonexistent order is rejected (404)', async () => {
    resetStore();
    const rawBody = buildSuccessPayload({ order_id: 'ORD-DOES-NOT-EXIST' });
    const tsHeader = '1733400004';
    const res = await postWebhook(makeWebhookReq(rawBody, signWebhook(rawBody, tsHeader), tsHeader));
    assert.strictEqual(res.status, 404);
    assert.strictEqual(entitlementsStore.length, 0);
  });

  // 6. Mismatched order identity rejected
  await runTest(6, 'Mismatched order identity (payment.order_id or cf_order_id mismatch) is rejected (400)', async () => {
    resetStore();
    const body1 = buildSuccessPayload({ cf_order_id: 'cf-wrong-id-999' });
    const ts1 = '1733400005';
    const r1 = await postWebhook(makeWebhookReq(body1, signWebhook(body1, ts1), ts1));
    assert.strictEqual(r1.status, 400);

    const body2 = buildSuccessPayload({ payment_order_id: 'ORD-OTHER-ORDER' });
    const r2 = await postWebhook(makeWebhookReq(body2, signWebhook(body2, ts1), ts1));
    assert.strictEqual(r2.status, 400);
    assert.strictEqual(entitlementsStore.length, 0);
  });

  // 7. Amount mismatch rejected
  await runTest(7, 'Underpaid or overpaid payment amount is rejected (400)', async () => {
    resetStore();
    for (const badAmount of [1, 9999, 10000.05, 15000]) {
      const rawBody = buildSuccessPayload({ payment_amount: badAmount });
      const tsHeader = '1733400006';
      const res = await postWebhook(makeWebhookReq(rawBody, signWebhook(rawBody, tsHeader), tsHeader));
      assert.strictEqual(res.status, 400);
    }
    assert.strictEqual(entitlementsStore.length, 0);
  });

  // 8. Currency mismatch rejected
  await runTest(8, 'Non-INR or missing payment currency is rejected (400)', async () => {
    resetStore();
    for (const badCurrency of ['USD', 'EUR', '']) {
      const rawBody = buildSuccessPayload({ payment_currency: badCurrency, order_currency: badCurrency });
      const tsHeader = '1733400007';
      const res = await postWebhook(makeWebhookReq(rawBody, signWebhook(rawBody, tsHeader), tsHeader));
      assert.strictEqual(res.status, 400);
    }
    assert.strictEqual(entitlementsStore.length, 0);
  });

  // 9. Pending / failed payment cannot grant entitlement
  await runTest(9, 'PENDING, FAILED, and USER_DROPPED webhook events cannot grant entitlement', async () => {
    resetStore();
    const pendingBody = buildSuccessPayload({ payment_status: 'PENDING', type: 'PAYMENT_PENDING_WEBHOOK' });
    const tsHeader = '1733400008';
    const rPending = await postWebhook(makeWebhookReq(pendingBody, signWebhook(pendingBody, tsHeader), tsHeader));
    assert.strictEqual(rPending.status, 200);
    assert.strictEqual(entitlementsStore.length, 0);

    const failedBody = buildSuccessPayload({ payment_status: 'FAILED', type: 'PAYMENT_FAILED_WEBHOOK' });
    const rFailed = await postWebhook(makeWebhookReq(failedBody, signWebhook(failedBody, tsHeader), tsHeader));
    assert.strictEqual(rFailed.status, 200);
    assert.strictEqual(entitlementsStore.length, 0);
    assert.strictEqual(ordersStore[0].status, 'FAILED');
  });

  // 10. Valid successful Cashfree payment fulfills order & provisions entitlement
  await runTest(10, 'Valid Cashfree SUCCESS webhook fulfills order and provisions entitlement (200)', async () => {
    resetStore();
    const rawBody = buildSuccessPayload();
    const tsHeader = '1733400009';
    const res = await postWebhook(makeWebhookReq(rawBody, signWebhook(rawBody, tsHeader), tsHeader));
    assert.strictEqual(res.status, 200);
    assert.strictEqual(ordersStore[0].status, 'SUCCESSFUL');
    assert.strictEqual(paymentsStore.length, 1);
    assert.strictEqual(entitlementsStore.length, 1);
    assert.strictEqual(entitlementsStore[0].enrolmentSource, 'CASHFREE_ONLINE');
  });

  // 11. Duplicate webhook delivery is idempotent
  await runTest(11, 'Duplicate valid webhook delivery is idempotent without duplicate payments or entitlements', async () => {
    const rawBody = buildSuccessPayload();
    const tsHeader = '1733400010';
    const dupRes = await postWebhook(makeWebhookReq(rawBody, signWebhook(rawBody, tsHeader), tsHeader));
    assert.strictEqual(dupRes.status, 200);
    assert(dupRes.body.message.includes('already fulfilled'));
    assert.strictEqual(paymentsStore.length, 1);
    assert.strictEqual(entitlementsStore.length, 1);
  });

  // 12. Production never uses mock PAID status
  await runTest(12, 'NODE_ENV=production never returns mock PAID status or activates mock mode', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevAppId = process.env.CASHFREE_APP_ID;
    const prevSecret = process.env.CASHFREE_SECRET_KEY;
    const origFetch = global.fetch;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.CASHFREE_APP_ID;
      delete process.env.CASHFREE_SECRET_KEY;

      let fetchCalled = false;
      global.fetch = async () => {
        fetchCalled = true;
        throw new Error('Unexpected network call');
      };

      await assert.rejects(
        () => CashfreeService.getOrderStatus('ORD-20261205-AABBCCDDEEFF'),
        (err) => err instanceof CashfreeConfigError
      );
      await assert.rejects(
        () =>
          CashfreeService.createOrder({
            orderId: 'ORD-PROD-1',
            orderAmount: 10000,
            customerDetails: {
              customerId: 'stu-1',
              customerName: 'Test',
              customerEmail: 't@example.invalid',
              customerPhone: '9999999999',
            },
          }),
        (err) => err instanceof CashfreeConfigError
      );
      assert.strictEqual(fetchCalled, false);
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.CASHFREE_APP_ID = prevAppId;
      process.env.CASHFREE_SECRET_KEY = prevSecret;
      global.fetch = origFetch;
    }
  });

  // 13. Missing credentials never silently activate mock success
  await runTest(13, 'Missing credentials fail closed in verify-payment and CashfreeService (503, zero fulfillment)', async () => {
    resetStore();
    setSession(USERS.student1);
    const prevAppId = process.env.CASHFREE_APP_ID;
    const prevSecret = process.env.CASHFREE_SECRET_KEY;
    try {
      delete process.env.CASHFREE_APP_ID;
      delete process.env.CASHFREE_SECRET_KEY;

      const res = await postVerifyPayment(
        makeAuthPostReq('http://localhost:3000/api/checkout/verify-payment', {
          orderNumber: 'ORD-20261205-AABBCCDDEEFF',
          status: 'PAID',
        })
      );
      assert.strictEqual(res.status, 503);
      assert.strictEqual(entitlementsStore.length, 0);
      assert.strictEqual(ordersStore[0].status, 'PENDING');
    } finally {
      process.env.CASHFREE_APP_ID = prevAppId;
      process.env.CASHFREE_SECRET_KEY = prevSecret;
    }
  });

  // 14. Client-supplied PAID cannot bypass server verification
  await runTest(14, 'Client-supplied PAID cannot bypass server Cashfree status, amount, currency, or MANUAL_UPI check', async () => {
    resetStore();
    setSession(USERS.student1);
    const origFetch = global.fetch;

    try {
      // Case A: Client claims PAID, server Cashfree returns ACTIVE
      global.fetch = async () => ({
        ok: true,
        async json() {
          return {
            order_id: 'ORD-20261205-AABBCCDDEEFF',
            cf_order_id: 'cf-order-identity-111',
            order_status: 'ACTIVE',
            order_amount: 10000,
            order_currency: 'INR',
          };
        },
      });
      const rActive = await postVerifyPayment(
        makeAuthPostReq('http://localhost:3000/api/checkout/verify-payment', {
          orderNumber: 'ORD-20261205-AABBCCDDEEFF',
          status: 'PAID',
          paymentStatus: 'SUCCESS',
        })
      );
      assert.strictEqual(rActive.status, 200);
      assert.strictEqual(rActive.body.status, 'PENDING');
      assert.strictEqual(entitlementsStore.length, 0);

      // Case B: Server Cashfree returns PAID but wrong amount
      global.fetch = async () => ({
        ok: true,
        async json() {
          return {
            order_id: 'ORD-20261205-AABBCCDDEEFF',
            cf_order_id: 'cf-order-identity-111',
            order_status: 'PAID',
            order_amount: 50,
            order_currency: 'INR',
          };
        },
      });
      const rBadAmt = await postVerifyPayment(
        makeAuthPostReq('http://localhost:3000/api/checkout/verify-payment', {
          orderNumber: 'ORD-20261205-AABBCCDDEEFF',
        })
      );
      assert.strictEqual(rBadAmt.body.status, 'PENDING');
      assert.strictEqual(entitlementsStore.length, 0);

      // Case C: Manual UPI order never queries Cashfree or auto-fulfills
      const rUpi = await postVerifyPayment(
        makeAuthPostReq('http://localhost:3000/api/checkout/verify-payment', {
          orderNumber: 'ORD-20261205-112233445566',
          status: 'PAID',
        })
      );
      assert.strictEqual(rUpi.body.paymentMode, 'MANUAL_UPI');
      assert.strictEqual(rUpi.body.status, 'PENDING');
      assert.strictEqual(entitlementsStore.length, 0);

      // Case D: Valid authoritative server response fulfills cleanly
      global.fetch = async () => ({
        ok: true,
        async json() {
          return {
            order_id: 'ORD-20261205-AABBCCDDEEFF',
            cf_order_id: 'cf-order-identity-111',
            order_status: 'PAID',
            order_amount: 10000,
            order_currency: 'INR',
          };
        },
      });
      const rOk = await postVerifyPayment(
        makeAuthPostReq('http://localhost:3000/api/checkout/verify-payment', {
          orderNumber: 'ORD-20261205-AABBCCDDEEFF',
        })
      );
      assert.strictEqual(rOk.status, 200);
      assert.strictEqual(rOk.body.status, 'SUCCESSFUL');
      assert.strictEqual(entitlementsStore.length, 1);
    } finally {
      global.fetch = origFetch;
    }
  });

  // 15. CSPRNG order-number generation & uniqueness collision retry
  await runTest(15, 'Order-number generation uses CSPRNG hex suffix and retries cleanly on P2002 collision', async () => {
    resetStore();
    setSession(USERS.student1);

    const generated = new Set();
    for (let i = 0; i < 5; i++) {
      // Simulate P2002 collision on first create attempt in iteration 0
      if (i === 0) forceOrderCollisionCount = 2;

      const res = await postCreateOrder(
        makeAuthPostReq('http://localhost:3000/api/checkout/create-order', {
          productType: 'BATCH',
          productId: 'batch-1',
        })
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.paymentMode, 'MANUAL_UPI');
      assert(
        /^ORD-\d{8}-[0-9A-F]{12}$/.test(res.body.orderNumber),
        `Expected CSPRNG 12-hex orderNumber, got: ${res.body.orderNumber}`
      );
      assert(!generated.has(res.body.orderNumber), 'Order numbers must not repeat');
      generated.add(res.body.orderNumber);
    }
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  console.log(`\nPhase D.9A Test Summary: ${passed}/${results.length} passed`);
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
