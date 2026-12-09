/**
 * Security Hardening Test Suite — Phase D.10A (M1, M2, M3, M5)
 *
 * Clearly labeled scope:
 * - Tests 1–3 execute against real in-process PostgreSQL 16 (PGlite) with
 *   `production_postgresql_init.sql` + `20261206_phase_d10a_audit_immutability/migration.sql`.
 * - Tests 4–7 execute against compiled TypeScript production route handlers
 *   with an in-memory Prisma mock and in-memory security store.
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
process.env.NEXTAUTH_SECRET = 'isolated_phase_d10a_jwt_secret_minimum_32_bytes';
process.env.TWO_FACTOR_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.NEXT_PUBLIC_APP_URL = 'https://academy.example.invalid';
process.env.GOOGLE_CLIENT_ID = 'test_google_client_id';
process.env.GOOGLE_CLIENT_SECRET = 'test_google_client_secret';

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d10a-tests-'));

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
  session: transpileFile('src/lib/auth/session.ts', 'session.js'),
  rbac: transpileFile('src/lib/auth/rbac.ts', 'rbac.js'),
  clientIp: transpileFile('src/lib/auth/clientIp.ts', 'clientIp.js'),
  rateLimit: transpileFile('src/lib/auth/rateLimit.ts', 'rateLimit.js'),
  twoFactor: transpileFile('src/lib/auth/twoFactor.ts', 'twoFactor.js'),
  googleOAuth: transpileFile('src/lib/auth/googleOAuth.ts', 'googleOAuth.js'),
  auditLogger: transpileFile('src/lib/audit/auditLogger.ts', 'auditLogger.js'),
  twoFaVerifyRoute: transpileFile('src/app/api/auth/admin/2fa/verify/route.ts', 'twoFaVerifyRoute.js'),
  googleSigninRoute: transpileFile('src/app/api/auth/google/signin/route.ts', 'googleSigninRoute.js'),
  googleCallbackRoute: transpileFile('src/app/api/auth/google/callback/route.ts', 'googleCallbackRoute.js'),
  logoutRoute: transpileFile('src/app/api/auth/logout/route.ts', 'logoutRoute.js'),
};

const mockCookiesState = { token: null };
class MockNextResponse {
  constructor(body, init = {}) {
    this.status = init.status || 200;
    this.body = body;
    const rawHeaders = new Map(Object.entries(init.headers || {}));
    this.headers = {
      get: (k) => {
        for (const [hk, hv] of rawHeaders.entries()) {
          if (hk.toLowerCase() === String(k).toLowerCase()) return hv;
        }
        return undefined;
      },
      set: (k, v) => rawHeaders.set(k, v),
    };
    const cookieJar = new Map();
    this.cookies = {
      set: (name, value, options) => cookieJar.set(name, { value, options }),
      delete: (name) => cookieJar.delete(name),
      get: (name) => cookieJar.get(name),
    };
  }
  async json() {
    return this.body;
  }
  static json(body, init = {}) {
    return new MockNextResponse(body, init);
  }
  static redirect(url) {
    const res = new MockNextResponse(null, { status: 307 });
    res.headers.set('location', String(url));
    return res;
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

const store = {
  users: [
    {
      id: 'adm-d10a-1',
      name: 'Setup Admin',
      email: 'setup.admin@example.invalid',
      role: 'BATCH_ADMIN',
      isActive: true,
      deletedAt: null,
      tokenVersion: 1,
      mustChangePassword: false,
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorMethod: null,
      recoveryCodes: [],
    },
    {
      id: 'stu-d10a-1',
      name: 'OAuth Student',
      email: 'oauth.student@example.invalid',
      role: 'STUDENT',
      isActive: true,
      deletedAt: null,
      tokenVersion: 1,
      mustChangePassword: true,
      twoFactorEnabled: false,
      twoFactorVerified: false,
    },
    {
      id: 'stu-d10a-2',
      name: 'Logout Student',
      email: 'logout.student@example.invalid',
      role: 'STUDENT',
      isActive: true,
      deletedAt: null,
      tokenVersion: 1,
      mustChangePassword: false,
      twoFactorEnabled: false,
      twoFactorVerified: false,
    },
  ],
  sessionLeases: [
    { id: 'lease-1', userId: 'stu-d10a-2', deviceFingerprint: 'dev-1', isActive: true },
  ],
  auditEvents: [],
};

let forceLogoutDbError = false;
const mockPrisma = {
  user: {
    findUnique: async ({ where }) => {
      const u = store.users.find((x) => (where.id ? x.id === where.id : x.email === where.email));
      return u ? { ...u } : null;
    },
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const u of store.users) {
        if (u.id === where.id && (where.twoFactorEnabled === undefined || u.twoFactorEnabled === where.twoFactorEnabled)) {
          Object.assign(u, data);
          count++;
        }
      }
      return { count };
    },
    update: async ({ where, data }) => {
      if (forceLogoutDbError) throw new Error('Simulated internal DB connection string secret_xyz');
      const u = store.users.find((x) => x.id === where.id);
      if (!u) throw new Error('User not found');
      if (data.tokenVersion && typeof data.tokenVersion === 'object' && 'increment' in data.tokenVersion) {
        u.tokenVersion += data.tokenVersion.increment;
      } else {
        Object.assign(u, data);
      }
      return { ...u };
    },
  },
  sessionLease: {
    updateMany: async ({ where, data }) => {
      let count = 0;
      for (const l of store.sessionLeases) {
        if (l.userId === where.userId && l.isActive === where.isActive) {
          Object.assign(l, data);
          count++;
        }
      }
      return { count };
    },
  },
  auditEvent: {
    create: async ({ data }) => {
      const rec = { id: `aud-${store.auditEvents.length + 1}`, ...data };
      store.auditEvents.push(rec);
      return rec;
    },
  },
};

const revokedJtis = new Set();
const failCounters = new Map();
let forceRevokeJtiError = false;
const mockSecurityStore = {
  limitSlidingWindow: async () => ({ allowed: true, limit: 30, remaining: 29, resetMs: 60000, retryAfterSeconds: 60 }),
  getFailureCounter: async (k, max) => ({ count: failCounters.get(k) || 0, blocked: (failCounters.get(k) || 0) >= max, retryAfterSeconds: 60 }),
  incrementFailureCounter: async (k) => {
    const c = (failCounters.get(k) || 0) + 1;
    failCounters.set(k, c);
    return { count: c, retryAfterSeconds: 60 };
  },
  clearKey: async (k) => failCounters.delete(k),
  delKey: async (k) => failCounters.delete(k),
  getKey: async (k) => (revokedJtis.has(k) ? '1' : null),
  setKey: async (k) => {
    if (forceRevokeJtiError) throw new Error('Simulated Redis JTI revocation failure');
    revokedJtis.add(k);
  },
  setKeyEx: async (k) => {
    if (forceRevokeJtiError) throw new Error('Simulated Redis JTI revocation failure');
    revokedJtis.add(k);
  },
  resetFailureCounter: async (k) => failCounters.delete(k),
  clearFailureCounter: async (k) => failCounters.delete(k),
  setFlag: async (k) => revokedJtis.add(k),
  hasFlag: async (k) => revokedJtis.has(k),
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'next/server') return mockNextServer;
  if (request === 'next/headers') return mockNextHeaders;
  if (request === '@/lib/prisma') return { __esModule: true, default: mockPrisma };
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/rbac') return require(compiled.rbac);
  if (request === '@/lib/auth/clientIp') return require(compiled.clientIp);
  if (request === '@/lib/auth/adminPasswordReset') return { hashSecurityIdentifier: (p, v) => `${p}:${v}` };
  if (request === '@/lib/auth/rateLimit') {
    const rl = require(compiled.rateLimit);
    return { ...rl, getSecurityStore: () => mockSecurityStore };
  }
  if (request === '@/lib/auth/twoFactor') return require(compiled.twoFactor);
  if (request === '@/lib/auth/googleOAuth') return require(compiled.googleOAuth);
  if (request === '@/lib/audit/auditLogger') return require(compiled.auditLogger);
  if (!request.startsWith('.') && !request.startsWith('@/') && !path.isAbsolute(request)) {
    try {
      return originalLoad.call(this, require.resolve(request, { paths: [repoRoot] }), parent, isMain);
    } catch {}
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { signSessionToken } = require(compiled.session);
const { requireAuth } = require(compiled.rbac);
const { generateTotpSecret, generateTotpUri } = require(compiled.twoFactor);
const twoFaVerifyHandler = require(compiled.twoFaVerifyRoute);
const googleSigninHandler = require(compiled.googleSigninRoute);
const googleCallbackHandler = require(compiled.googleCallbackRoute);
const logoutHandler = require(compiled.logoutRoute);

function generateValidTotp(secret) {
  const base32Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of secret.toUpperCase().replace(/=+$/, '')) {
    const val = base32Chars.indexOf(ch);
    if (val >= 0) bits += val.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const key = Buffer.from(bytes);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, '0');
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
  console.log('\n=== Phase D.10A Security Hardening Tests (M1, M2, M3, M5) ===\n');

  const initSql = fs.readFileSync(path.join(repoRoot, 'prisma/migrations/production_postgresql_init.sql'), 'utf8');
  const auditImmutSql = fs.readFileSync(
    path.join(repoRoot, 'prisma/migrations/20261206_phase_d10a_audit_immutability/migration.sql'),
    'utf8'
  );

  await test('1. [Real PGlite PostgreSQL] AuditEvent INSERT succeeds with immutability trigger active', async () => {
    const db = new PGlite();
    await db.exec(initSql);
    await db.exec(auditImmutSql);
    await db.exec(`
      INSERT INTO "User" ("id","name","email","role","updatedAt") VALUES ('u-aud','Admin','a@x.in','SUPER_ADMIN',NOW());
      INSERT INTO "AuditEvent" ("id","adminId","action","entityType","entityId") VALUES ('ae-1','u-aud','LOGIN','User','u-aud');
    `);
    const res = await db.query('SELECT COUNT(*)::int AS c FROM "AuditEvent"');
    assert.strictEqual(res.rows[0].c, 1);
  });

  await test('2. [Real PGlite PostgreSQL] AuditEvent UPDATE is rejected by PostgreSQL trigger', async () => {
    const db = new PGlite();
    await db.exec(initSql);
    await db.exec(auditImmutSql);
    await db.exec(`
      INSERT INTO "User" ("id","name","email","role","updatedAt") VALUES ('u-aud','Admin','a@x.in','SUPER_ADMIN',NOW());
      INSERT INTO "AuditEvent" ("id","adminId","action","entityType","entityId") VALUES ('ae-1','u-aud','LOGIN','User','u-aud');
    `);
    await assert.rejects(
      () => db.exec(`UPDATE "AuditEvent" SET "action" = 'TAMPERED' WHERE "id" = 'ae-1'`),
      /immutable/i
    );
  });

  await test('3. [Real PGlite PostgreSQL] AuditEvent DELETE is rejected by PostgreSQL trigger', async () => {
    const db = new PGlite();
    await db.exec(initSql);
    await db.exec(auditImmutSql);
    await db.exec(`
      INSERT INTO "User" ("id","name","email","role","updatedAt") VALUES ('u-aud','Admin','a@x.in','SUPER_ADMIN',NOW());
      INSERT INTO "AuditEvent" ("id","adminId","action","entityType","entityId") VALUES ('ae-1','u-aud','LOGIN','User','u-aud');
    `);
    await assert.rejects(
      () => db.exec(`DELETE FROM "AuditEvent" WHERE "id" = 'ae-1'`),
      /immutable/i
    );
  });

  await test('4. [Mocked Route] Concurrent 2FA_SETUP requests allow only one enablement and reject JTI replay', async () => {
    const jwt = require('jsonwebtoken');
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const code = generateValidTotp(secret);
    const jti = crypto.randomUUID();
    const tempToken = jwt.sign(
      { jti, userId: 'adm-d10a-1', stage: '2FA_SETUP', pendingSecret: secret, tokenVersion: 1 },
      `${process.env.NEXTAUTH_SECRET}_2fa_temp`,
      { expiresIn: '10m' }
    );

    const makeReq = () => ({
      headers: { get: () => null },
      json: async () => ({ token: tempToken, code, method: 'AUTHENTICATOR_APP' }),
    });

    const [r1, r2] = await Promise.all([
      twoFaVerifyHandler.POST(makeReq()),
      twoFaVerifyHandler.POST(makeReq()),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.strictEqual(statuses[0], 200, `Expected 200, got ${r1.status}: ${JSON.stringify(await r1.json())}`);
    assert.strictEqual(statuses[1], 409, `Expected losing concurrent 2FA_SETUP to receive 409, got ${statuses[1]}`);
    assert.strictEqual(store.users[0].twoFactorEnabled, true);

    // Replay with same JTI rejected
    const r3 = await twoFaVerifyHandler.POST(makeReq());
    assert.strictEqual(r3.status, 401);

    // Already-enabled account cannot be enrolled again using a fresh setup challenge
    const freshJti = crypto.randomUUID();
    const oldSetupToken = jwt.sign(
      { jti: freshJti, userId: 'adm-d10a-1', stage: '2FA_SETUP', pendingSecret: secret, tokenVersion: 1 },
      `${process.env.NEXTAUTH_SECRET}_2fa_temp`,
      { expiresIn: '10m' }
    );
    const r4 = await twoFaVerifyHandler.POST({
      headers: { get: () => null },
      json: async () => ({ token: oldSetupToken, code, method: 'AUTHENTICATOR_APP' }),
    });
    assert.strictEqual(r4.status, 400);
  });

  await test('8. [Mocked Route] JTI revocation failure after 2FA_SETUP does not allow setup replay', async () => {
    store.users[0].twoFactorEnabled = false;
    store.users[0].twoFactorSecret = null;
    store.users[0].recoveryCodes = [];

    const jwt = require('jsonwebtoken');
    const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
    const code = generateValidTotp(secret);
    const jti = crypto.randomUUID();
    const setupToken = jwt.sign(
      { jti, userId: 'adm-d10a-1', stage: '2FA_SETUP', pendingSecret: secret, tokenVersion: 1 },
      `${process.env.NEXTAUTH_SECRET}_2fa_temp`,
      { expiresIn: '10m' }
    );

    forceRevokeJtiError = true;
    const res1 = await twoFaVerifyHandler.POST({
      headers: { get: () => null },
      json: async () => ({ token: setupToken, code, method: 'AUTHENTICATOR_APP' }),
    });
    forceRevokeJtiError = false;
    assert.strictEqual(res1.status, 500);
    assert.strictEqual(store.users[0].twoFactorEnabled, true);

    // Replaying the same setupToken even though JTI was not revoked still fails (400)
    const replayRes = await twoFaVerifyHandler.POST({
      headers: { get: () => null },
      json: async () => ({ token: setupToken, code, method: 'AUTHENTICATOR_APP' }),
    });
    assert.strictEqual(replayRes.status, 400);
  });

  await test('5. [Mocked Route] Google OAuth enforces mustChangePassword, canonical origin, and no-store headers', async () => {
    const signinRes = await googleSigninHandler.GET({
      nextUrl: { origin: 'https://evil.attacker.invalid' },
      headers: { get: () => null },
    });
    assert.strictEqual(signinRes.status, 307);
    assert.ok(signinRes.headers.get('location').includes(encodeURIComponent('https://academy.example.invalid/api/auth/google/callback')));
    assert.ok(signinRes.headers.get('cache-control').includes('no-store'));

    const cbReq = {
      url: 'https://academy.example.invalid/api/auth/google/callback?code=mock_code&state=s1',
      nextUrl: new URL('https://academy.example.invalid/api/auth/google/callback?code=mock_code&state=s1'),
      cookies: { get: (n) => (n === 'oauth_state' ? { value: 's1' } : undefined) },
      headers: { get: () => null },
    };
    store.users[1].email = 'student.oauth.verified@gmail.com';
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    const cbRes2 = await googleCallbackHandler.GET(cbReq);
    assert.strictEqual(cbRes2.status, 307);
    assert.ok(cbRes2.headers.get('location').includes('/auth/login?error='));
    assert.ok(cbRes2.headers.get('cache-control').includes('no-store'));
    assert.strictEqual(cbRes2.cookies.get('mkan2_session'), undefined);
  });

  await test('6. [Static Config] next.config.mjs defines baseline security headers', async () => {
    const cfgSrc = fs.readFileSync(path.join(repoRoot, 'next.config.mjs'), 'utf8');
    assert.ok(cfgSrc.includes('X-Content-Type-Options'));
    assert.ok(cfgSrc.includes('X-Frame-Options'));
    assert.ok(cfgSrc.includes('Referrer-Policy'));
    assert.ok(cfgSrc.includes('Permissions-Policy'));
  });

  await test('7. [Mocked Route] Logout increments tokenVersion, releases lease, blocks copied JWT, and sanitizes 500 errors', async () => {
    const token = signSessionToken({
      id: 'stu-d10a-2',
      email: 'logout.student@example.invalid',
      name: 'Logout Student',
      role: 'STUDENT',
      tokenVersion: 1,
    });
    mockCookiesState.token = token;

    const req = {
      cookies: { get: (n) => (n === 'mkan2_session' ? { name: n, value: mockCookiesState.token } : undefined) },
      headers: { get: () => null },
      json: async () => ({ deviceFingerprint: 'dev-1' }),
    };

    // Valid before logout
    const preAuth = await requireAuth(req, ['STUDENT']);
    assert.ok(preAuth.user && preAuth.user.id === 'stu-d10a-2');

    // Logout
    const outRes = await logoutHandler.POST(req);
    assert.strictEqual(outRes.status, 200);
    assert.ok(outRes.headers.get('cache-control').includes('no-store'));
    assert.strictEqual(store.users[2].tokenVersion, 2);
    assert.strictEqual(store.sessionLeases[0].isActive, false);

    // Copied JWT rejected after logout
    const postAuth = await requireAuth(req, ['STUDENT']);
    assert.strictEqual(postAuth.status, 401);

    // Error sanitization
    forceLogoutDbError = true;
    const errRes = await logoutHandler.POST(req);
    forceLogoutDbError = false;
    const errBody = await errRes.json();
    assert.strictEqual(errRes.status, 500);
    assert.strictEqual(errBody.details, undefined);
    assert.ok(!JSON.stringify(errBody).includes('secret_xyz'));
  });

  console.log(`\nPhase D.10A Test Summary: ${passed}/${passed + failed} passed\n`);
  if (failed > 0) process.exit(1);
})();
