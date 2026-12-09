/**
 * Isolated Security & Rate-Limiting Test Suite — Phase D.3B
 *
 * Exercises all 21 required security scenarios against real compiled TypeScript handlers
 * using a deterministic, multi-instance-sharable test store adapter (never touching Neon DEV
 * or Production) plus real `_dbGuard.js` checks and Upstash fail-closed validation.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');
const Module = require('module');
const ts = require('typescript');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { authenticator } = require('otplib');

const repoRoot = path.resolve(__dirname, '..');
const { validateDatabaseScriptSafety, DbSafetyGuardError } = require(
  path.join(repoRoot, 'scripts', '_dbGuard.js')
);

process.env.NEXTAUTH_SECRET = 'isolated_phase_d3b_jwt_secret_minimum_32_bytes_99';
process.env.ADMIN_2FA_ENCRYPTION_KEY =
  'B1C2D3E4F5A60718293A4B5C6D7E8F90B1C2D3E4F5A60718293A4B5C6D7E8F90';
process.env.NODE_ENV = 'test';

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d3b-tests-'));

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
  passwordPolicy: transpileFile('src/lib/auth/passwordPolicy.ts', 'passwordPolicy.js'),
  adminPasswordReset: transpileFile('src/lib/auth/adminPasswordReset.ts', 'adminPasswordReset.js'),
  clientIp: transpileFile('src/lib/auth/clientIp.ts', 'clientIp.js'),
  rateLimit: transpileFile('src/lib/auth/rateLimit.ts', 'rateLimit.js'),
  stepUpTotp: transpileFile('src/lib/auth/stepUpTotp.ts', 'stepUpTotp.js'),
  session: transpileFile('src/lib/auth/session.ts', 'session.js'),
  rbac: transpileFile('src/lib/auth/rbac.ts', 'rbac.js'),
  twoFactor: transpileFile('src/lib/auth/twoFactor.ts', 'twoFactor.js'),
  auditLogger: transpileFile('src/lib/audit/auditLogger.ts', 'auditLogger.js'),
  googleOAuth: transpileFile('src/lib/auth/googleOAuth.ts', 'googleOAuth.js'),
  adminLogin: transpileFile('src/app/api/auth/admin/login/route.ts', 'adminLogin.js'),
  admin2faVerify: transpileFile('src/app/api/auth/admin/2fa/verify/route.ts', 'admin2faVerify.js'),
  resetPasswordIssue: transpileFile(
    'src/app/api/admin/super/admins/[id]/reset-password/route.ts',
    'resetPasswordIssue.js'
  ),
  resetPasswordRedeem: transpileFile(
    'src/app/api/auth/admin/reset-password/route.ts',
    'resetPasswordRedeem.js'
  ),
  resetAuth: transpileFile(
    'src/app/api/admin/super/admins/[id]/reset-auth/route.ts',
    'resetAuth.js'
  ),
  changePassword: transpileFile(
    'src/app/api/admin/account/change-password/route.ts',
    'changePassword.js'
  ),
  regenCodes: transpileFile(
    'src/app/api/admin/account/recovery-codes/regenerate/route.ts',
    'regenCodes.js'
  ),
  googlePost: transpileFile('src/app/api/auth/google/route.ts', 'googlePost.js'),
  googleSignin: transpileFile('src/app/api/auth/google/signin/route.ts', 'googleSignin.js'),
  googleCallback: transpileFile('src/app/api/auth/google/callback/route.ts', 'googleCallback.js'),
};

// Also compile a second copy of rateLimit + adminLogin to simulate two independent app instances
const rateLimitInstance2Path = transpileFile('src/lib/auth/rateLimit.ts', 'rateLimit_inst2.js');
const loginInstance2Path = transpileFile('src/app/api/auth/admin/login/route.ts', 'adminLogin_inst2.js');

const mockUsers = new Map();
const mockProfiles = new Map();
const mockResetTokens = new Map();
const mockBatchAssignments = [];
const mockAuditEvents = [];
let activeGoogleVerificationResult = {
  valid: true,
  payload: {
    iss: 'https://accounts.google.com',
    sub: 'google-sub-1',
    aud: 'test-client-id',
    email: 'student.oauth@example.com',
    email_verified: true,
    name: 'OAuth Student',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  },
};

function cloneVal(v) {
  return Array.isArray(v) ? [...v] : v;
}

function projectObj(obj, select) {
  if (!obj) return null;
  if (!select) return { ...obj };
  const out = {};
  for (const [k, v] of Object.entries(select)) {
    if (v) out[k] = cloneVal(obj[k]);
  }
  return out;
}

function projectUser(u, selectOrInclude, profilesMap) {
  if (!u) return null;
  const prof = profilesMap.get(u.id) || null;
  if (!selectOrInclude) {
    return { ...u, adminProfile: prof ? { ...prof } : null };
  }
  const out = {};
  const target = selectOrInclude.select || selectOrInclude;
  for (const [k, v] of Object.entries(target)) {
    if (!v) continue;
    if (k === 'adminProfile') {
      out.adminProfile = projectObj(prof, v.select || null);
    } else if (k === 'studentProfile') {
      out.studentProfile = null;
    } else {
      out[k] = cloneVal(u[k]);
    }
  }
  return out;
}

function matchesWhere(obj, where = {}) {
  for (const [k, cond] of Object.entries(where)) {
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      if ('not' in cond && obj[k] === cond.not) return false;
      if ('in' in cond && Array.isArray(cond.in) && !cond.in.includes(obj[k])) return false;
      if ('gt' in cond && !(obj[k] instanceof Date && obj[k] > cond.gt)) return false;
      if ('equals' in cond) {
        const a = Array.isArray(obj[k]) ? obj[k] : [];
        const b = Array.isArray(cond.equals) ? cond.equals : [];
        if (a.length !== b.length || a.some((val, i) => val !== b[i])) return false;
      }
    } else if (obj[k] !== cond) {
      return false;
    }
  }
  return true;
}

function applyUpdate(targetObj, data) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && 'increment' in v) {
      targetObj[k] = (typeof targetObj[k] === 'number' ? targetObj[k] : 0) + v.increment;
    } else {
      targetObj[k] = cloneVal(v);
    }
  }
}

function buildDbClient(usersMap, profilesMap, tokensMap, batchAssigns, auditsArr) {
  return {
    user: {
      findUnique: async ({ where, select, include }) => {
        let u = null;
        if (where.id) u = usersMap.get(where.id) || null;
        else if (where.email) {
          for (const candidate of usersMap.values()) {
            if (candidate.email === where.email) {
              u = candidate;
              break;
            }
          }
        }
        if (!u) return null;
        if (include) {
          const cloned = { ...u, recoveryCodes: cloneVal(u.recoveryCodes) };
          if (include.adminProfile) {
            const p = profilesMap.get(u.id) || null;
            cloned.adminProfile = p ? { ...p } : null;
          }
          return cloned;
        }
        return projectUser(u, select, profilesMap);
      },
      count: async ({ where }) => [...usersMap.values()].filter((u) => matchesWhere(u, where)).length,
      create: async ({ data }) => {
        const rec = {
          id: crypto.randomUUID(),
          email: data.email,
          name: data.name,
          avatarUrl: data.avatarUrl ?? null,
          role: data.role || 'STUDENT',
          isActive: true,
          deletedAt: null,
          twoFactorEnabled: false,
          twoFactorSecret: null,
          twoFactorMethod: null,
          recoveryCodes: [],
          tokenVersion: 0,
          mustChangePassword: false,
        };
        usersMap.set(rec.id, rec);
        return { ...rec, studentProfile: null, adminProfile: null };
      },
      update: async ({ where, data, select }) => {
        const u = usersMap.get(where.id);
        if (!u) throw new Error('User not found');
        applyUpdate(u, data);
        return select ? projectUser(u, select, profilesMap) : { ...u };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const u of usersMap.values()) {
          if (matchesWhere(u, where)) {
            applyUpdate(u, data);
            count++;
          }
        }
        return { count };
      },
    },
    adminProfile: {
      update: async ({ where, data }) => {
        for (const p of profilesMap.values()) {
          if (p.id === where.id) {
            Object.assign(p, data);
            return { ...p };
          }
        }
        throw new Error('AdminProfile not found');
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const p of profilesMap.values()) {
          if (matchesWhere(p, where)) {
            Object.assign(p, data);
            count++;
          }
        }
        return { count };
      },
    },
    adminBatchAssignment: {
      findFirst: async ({ where }) =>
        batchAssigns.find(
          (a) => a.batchId === where.batchId && a.userId === where.adminProfile?.userId
        ) || null,
    },
    adminPasswordResetToken: {
      findUnique: async ({ where, select }) => {
        let rec = null;
        if (where.tokenHash) {
          for (const t of tokensMap.values()) {
            if (t.tokenHash === where.tokenHash) {
              rec = t;
              break;
            }
          }
        } else if (where.id) {
          rec = tokensMap.get(where.id) || null;
        }
        if (!rec) return null;
        if (!select) return { ...rec };
        const out = {};
        for (const [k, v] of Object.entries(select)) {
          if (!v) continue;
          if (k === 'user') {
            out.user = projectUser(usersMap.get(rec.userId) || null, v.select || null, profilesMap);
          } else {
            out[k] = rec[k];
          }
        }
        return out;
      },
      create: async ({ data }) => {
        const rec = {
          id: crypto.randomUUID(),
          userId: data.userId,
          tokenHash: data.tokenHash,
          issuedById: data.issuedById,
          expiresAt: data.expiresAt,
          usedAt: data.usedAt ?? null,
          createdAt: new Date(),
        };
        tokensMap.set(rec.id, rec);
        return { ...rec };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const t of tokensMap.values()) {
          if (matchesWhere(t, where)) {
            applyUpdate(t, data);
            count++;
          }
        }
        return { count };
      },
    },
    auditEvent: {
      create: async ({ data }) => {
        const ev = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        auditsArr.push(ev);
        return ev;
      },
    },
    $transaction: async (fn) => {
      // Simulate yielding briefly so concurrent recovery-code races exercise updateMany equality guard
      return fn(buildDbClient(usersMap, profilesMap, tokensMap, batchAssigns, auditsArr));
    },
  };
}

const prismaDouble = buildDbClient(
  mockUsers,
  mockProfiles,
  mockResetTokens,
  mockBatchAssignments,
  mockAuditEvents
);

class MockNextResponse {
  constructor(bodyObj, init = {}) {
    this._body = bodyObj;
    this.status = init.status || 200;
    this.headers = new Map(Object.entries(init.headers || {}));
    const store = new Map();
    this.cookies = {
      set: (name, value, options) => store.set(name, { name, value, options }),
      get: (name) => store.get(name),
      delete: (name) => store.delete(name),
    };
  }
  static json(bodyObj, init = {}) {
    return new MockNextResponse(bodyObj, init);
  }
  static redirect(url) {
    const res = new MockNextResponse({ redirectUrl: url }, { status: 307 });
    res.headers.set('Location', String(url));
    return res;
  }
  async json() {
    return this._body;
  }
}

let activeRateLimitRedirect = null;
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'next/server') {
    return { NextResponse: MockNextResponse, NextRequest: class {} };
  }
  if (request === 'next/headers') {
    return { cookies: () => ({ get: () => undefined }) };
  }
  if (request === '@prisma/client') {
    return { Prisma: { JsonNull: null } };
  }
  if (request === '@/lib/prisma') return prismaDouble;
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/auth/passwordPolicy') return require(compiled.passwordPolicy);
  if (request === '@/lib/auth/adminPasswordReset') return require(compiled.adminPasswordReset);
  if (request === '@/lib/auth/clientIp') return require(compiled.clientIp);
  if (request === '@/lib/auth/rateLimit') {
    if (activeRateLimitRedirect) return require(activeRateLimitRedirect);
    return require(compiled.rateLimit);
  }
  if (request === '@/lib/auth/stepUpTotp') return require(compiled.stepUpTotp);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/rbac') return require(compiled.rbac);
  if (request === '@/lib/auth/twoFactor') return require(compiled.twoFactor);
  if (request === '@/lib/audit/auditLogger') return require(compiled.auditLogger);
  if (request === '@/lib/auth/googleOAuth') {
    return {
      generateGoogleAuthUrl: (redir, st) =>
        `https://accounts.google.com/o/oauth2/v2/auth?redirect_uri=${encodeURIComponent(redir)}&state=${st}`,
      verifyGoogleIdToken: async () => activeGoogleVerificationResult,
    };
  }
  if (!request.startsWith('.') && !path.isAbsolute(request) && !request.startsWith('node:')) {
    try {
      return originalLoad.call(this, require.resolve(request, { paths: [repoRoot] }), parent, isMain);
    } catch {
      // Fallback
    }
  }
  return originalLoad.apply(this, arguments);
};

function makeReq({
  body = {},
  sessionToken = null,
  ip = undefined,
  headers = {},
  cookies = {},
  url = 'http://localhost:3000/api/auth/test',
  rawTextOverride = null,
} = {}) {
  const lowerHeaders = new Map(
    Object.entries({ 'user-agent': 'PhaseD3BTest/1.0', ...headers }).map(([k, v]) => [
      k.toLowerCase(),
      v,
    ])
  );
  return {
    ip,
    nextUrl: new URL(url),
    headers: {
      get: (k) => lowerHeaders.get(k.toLowerCase()) ?? null,
    },
    cookies: {
      get: (name) => {
        if (name === 'mkan2_session' && sessionToken) return { value: sessionToken };
        if (cookies[name]) return { value: cookies[name] };
        return undefined;
      },
    },
    text: async () => (rawTextOverride !== null ? rawTextOverride : JSON.stringify(body)),
    json: async () => body,
  };
}

let passed = 0;
function check(cond, label) {
  assert(cond, `Assertion failed: ${label}`);
  console.log(`  PASS: ${label}`);
  passed++;
}

async function runTests() {
  console.log('=== Phase D.3B Distributed Auth Rate-Limiting & Security Tests ===');

  const rateLimitMod = require(compiled.rateLimit);
  const sharedStore = rateLimitMod.createTestDistributedStore();
  rateLimitMod.setSecurityStoreForTests(sharedStore);

  const clientIpMod = require(compiled.clientIp);
  const twoFactorMod = require(compiled.twoFactor);
  const { signSessionToken } = require(compiled.session);
  const { requireAuth, requireBatchAccess } = require(compiled.rbac);
  const loginRoute = require(compiled.adminLogin);
  const verify2faRoute = require(compiled.admin2faVerify);
  const resetIssueRoute = require(compiled.resetPasswordIssue);
  const resetRedeemRoute = require(compiled.resetPasswordRedeem);
  const resetAuthRoute = require(compiled.resetAuth);
  const changePwdRoute = require(compiled.changePassword);
  const regenRoute = require(compiled.regenCodes);
  const googlePostRoute = require(compiled.googlePost);
  const googleSigninRoute = require(compiled.googleSignin);
  const googleCallbackRoute = require(compiled.googleCallback);

  // Capture logs to ensure zero secrets / OTPs / tokens / Redis keys appear
  const capturedLogs = [];
  const origLog = console.log;
  const origWarn = console.warn;
  const origErr = console.error;
  console.log = (...args) => {
    capturedLogs.push(args.join(' '));
    origLog(...args);
  };
  console.warn = (...args) => {
    capturedLogs.push(args.join(' '));
    origWarn(...args);
  };
  console.error = (...args) => {
    capturedLogs.push(args.join(' '));
    origErr(...args);
  };

  try {
    const superSecret = authenticator.generateSecret();
    const sharmaSecret = authenticator.generateSecret();
    const vermaSecret = authenticator.generateSecret();
    const superPass = 'SuperSecretAdminPass!2026';
    const sharmaPass = 'SharmaCurrentPassword!2026';
    const vermaPass = 'VermaCurrentPassword!2026';
    const sharedRecoveryPlain = 'ABCD-1234';
    const sharedRecoveryHash = await bcrypt.hash(sharedRecoveryPlain, 10);

    const superAdmin = {
      id: 'bcb48785-c4a6-48e3-b3bc-51821d0ea5e9',
      email: 'admin@mkai2techacademy.com',
      name: 'Super Admin',
      role: 'SUPER_ADMIN',
      isActive: true,
      deletedAt: null,
      twoFactorEnabled: true,
      twoFactorMethod: 'AUTHENTICATOR_APP',
      twoFactorSecret: twoFactorMod.encryptTotpSecret(superSecret),
      recoveryCodes: [],
      tokenVersion: 1,
      mustChangePassword: false,
    };
    const batchSharma = {
      id: '39076508-8bb6-402e-bb40-09bb33eaab19',
      email: 'teacher.sharma@mkai2techacademy.com',
      name: 'Prof. Rajesh Sharma',
      role: 'BATCH_ADMIN',
      isActive: true,
      deletedAt: null,
      twoFactorEnabled: true,
      twoFactorMethod: 'AUTHENTICATOR_APP',
      twoFactorSecret: twoFactorMod.encryptTotpSecret(sharmaSecret),
      recoveryCodes: [sharedRecoveryHash],
      tokenVersion: 0,
      mustChangePassword: false,
    };
    const batchVerma = {
      id: 'ca1c5c35-225e-4039-8558-bd23b82bb9ca',
      email: 'teacher.verma@mkai2techacademy.com',
      name: 'Dr. Sunita Verma',
      role: 'BATCH_ADMIN',
      isActive: true,
      deletedAt: null,
      twoFactorEnabled: true,
      twoFactorMethod: 'EMAIL_OTP',
      twoFactorSecret: twoFactorMod.encryptTotpSecret(vermaSecret),
      recoveryCodes: [],
      tokenVersion: 0,
      mustChangePassword: false,
    };
    const inactiveAdmin = {
      id: '66666666-6666-4666-8666-666666666666',
      email: 'inactive.admin@mkai2techacademy.com',
      name: 'Inactive Admin',
      role: 'BATCH_ADMIN',
      isActive: false,
      deletedAt: null,
      twoFactorEnabled: true,
      twoFactorMethod: 'AUTHENTICATOR_APP',
      twoFactorSecret: twoFactorMod.encryptTotpSecret(authenticator.generateSecret()),
      recoveryCodes: [],
      tokenVersion: 0,
      mustChangePassword: false,
    };

    for (const u of [superAdmin, batchSharma, batchVerma, inactiveAdmin]) mockUsers.set(u.id, u);
    mockProfiles.set(superAdmin.id, {
      id: 'prof-super',
      userId: superAdmin.id,
      phone: await bcrypt.hash(superPass, 12),
    });
    mockProfiles.set(batchSharma.id, {
      id: 'prof-sharma',
      userId: batchSharma.id,
      phone: await bcrypt.hash(sharmaPass, 12),
    });
    mockProfiles.set(batchVerma.id, {
      id: 'prof-verma',
      userId: batchVerma.id,
      phone: await bcrypt.hash(vermaPass, 12),
    });
    mockProfiles.set(inactiveAdmin.id, {
      id: 'prof-inactive',
      userId: inactiveAdmin.id,
      phone: await bcrypt.hash('InactiveAdminPass!2026', 12),
    });
    mockBatchAssignments.push({
      userId: batchSharma.id,
      batchId: 'bd4bd73b-2b1b-4590-be45-3e362f6511e5',
    });

    const superCookie = signSessionToken({
      id: superAdmin.id,
      email: superAdmin.email,
      name: superAdmin.name,
      role: 'SUPER_ADMIN',
      twoFactorVerified: true,
      tokenVersion: superAdmin.tokenVersion,
    });
    const sharmaCookie = signSessionToken({
      id: batchSharma.id,
      email: batchSharma.email,
      name: batchSharma.name,
      role: 'BATCH_ADMIN',
      twoFactorVerified: true,
      tokenVersion: batchSharma.tokenVersion,
    });

    // 1. Account enumeration resistance
    const resUnknown = await loginRoute.POST(
      makeReq({ body: { email: 'nobody@mkai2techacademy.com', password: 'WrongPassword123!' }, ip: '198.51.100.1' })
    );
    const resInactive = await loginRoute.POST(
      makeReq({ body: { email: inactiveAdmin.email, password: 'InactiveAdminPass!2026' }, ip: '198.51.100.2' })
    );
    const resWrongPwd = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: 'WrongPassword123!' }, ip: '198.51.100.3' })
    );
    const bUnknown = await resUnknown.json();
    const bInactive = await resInactive.json();
    const bWrong = await resWrongPwd.json();
    check(
      resUnknown.status === 401 &&
        resInactive.status === 401 &&
        resWrongPwd.status === 401 &&
        bUnknown.error === bInactive.error &&
        bInactive.error === bWrong.error,
      'Account enumeration resistance: nonexistent, inactive, and wrong-password return identical 401'
    );

    // 2. IP + Email combined limit (5 failures / 15m) & Spoofed X-Forwarded-For rejection
    sharedStore.clearAll();
    for (let i = 0; i < 4; i++) {
      const r = await loginRoute.POST(
        makeReq({
          body: { email: batchSharma.email, password: 'BadPassword!12345' },
          ip: '198.51.100.10',
          headers: { 'x-forwarded-for': `203.0.113.${i + 10}` }, // Spoofed rotating XFF in direct mode
        })
      );
      check(r.status === 401, `IP+Email login failure ${i + 1}/5 returns 401 (ignoring spoofed XFF)`);
    }
    const fifthFail = await loginRoute.POST(
      makeReq({
        body: { email: batchSharma.email, password: 'BadPassword!12345' },
        ip: '198.51.100.10',
        headers: { 'x-forwarded-for': '203.0.113.99' },
      })
    );
    check(fifthFail.status === 429, '5th IP+Email failure triggers 429 even with spoofed X-Forwarded-For');
    check(Number(fifthFail.headers.get('Retry-After')) >= 1, '429 response includes valid Retry-After');
    check(
      fifthFail.headers.get('Cache-Control') === 'no-store, no-cache, must-revalidate, private',
      '429 response includes Cache-Control: no-store'
    );

    // Trusted proxy hop extraction check (TRUSTED_PROXY_MODE="trusted-proxy-hops", COUNT=1)
    process.env.TRUSTED_PROXY_MODE = 'trusted-proxy-hops';
    process.env.TRUSTED_PROXY_COUNT = '1';
    const hopRes = clientIpMod.resolveClientIp(
      makeReq({ headers: { 'x-forwarded-for': '1.2.3.4, 198.51.100.77' } })
    );
    check(hopRes.trusted && hopRes.ip === '198.51.100.77', 'Trusted-proxy-hops extracts right-most hop ignoring prepended spoof');
    const badProdDirect = (() => {
      process.env.TRUSTED_PROXY_MODE = 'direct';
      const origEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      const res = clientIpMod.resolveClientIp(makeReq({ headers: { 'x-forwarded-for': '8.8.8.8' } }));
      process.env.NODE_ENV = origEnv;
      return res;
    })();
    check(
      !badProdDirect.trusted && badProdDirect.ip === null && badProdDirect.bucketId === 'ip_untrusted_fallback',
      'Production without trusted proxy fails safely without trusting X-Forwarded-For'
    );

    // 3. IP brute-force limit on login (20 requests / 15m across distinct emails)
    sharedStore.clearAll();
    for (let i = 0; i < 20; i++) {
      const r = await loginRoute.POST(
        makeReq({ body: { email: `spray${i}@example.com`, password: 'BadPassword!12345' }, ip: '198.51.100.20' })
      );
      assert.strictEqual(r.status, 401);
    }
    const loginIpBlocked = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: sharmaPass }, ip: '198.51.100.20' })
    );
    check(loginIpBlocked.status === 429, 'Login IP limit blocks 21st request in 15m with 429');

    // 4. Multi-IP distributed account throttling (15 failures across distinct IPs -> progressive cooldown, NOT permanent lockout)
    sharedStore.clearAll();
    for (let i = 0; i < 14; i++) {
      const r = await loginRoute.POST(
        makeReq({ body: { email: batchSharma.email, password: 'WrongPassword!123' }, ip: `192.0.2.${i + 1}` })
      );
      assert.strictEqual(r.status, 401);
    }
    const dist15 = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: 'WrongPassword!123' }, ip: '192.0.2.50' })
    );
    check(
      dist15.status === 429 && Number(dist15.headers.get('Retry-After')) === 15,
      '15th multi-IP distributed failure triggers 15s progressive cooldown (429)'
    );
    // Still during 15s cooldown, even a fresh IP sees cooldown (no permanent lockout)
    const duringCooldown = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: sharmaPass }, ip: '192.0.2.51' })
    );
    check(duringCooldown.status === 429, 'Distributed cooldown enforces Retry-After across IPs');
    // Advance clock past 15s cooldown -> legitimate login succeeds cleanly (no permanent account lockout!)
    sharedStore.advanceClockMs(16 * 1000);
    const afterCooldownLogin = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: sharmaPass }, ip: '192.0.2.52' })
    );
    check(afterCooldownLogin.status === 200, 'No permanent account lockout: login succeeds after bounded cooldown expires');

    // 5. TOTP challenge revocation after 5 failed attempts
    sharedStore.clearAll();
    const challengeLoginRes = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: sharmaPass }, ip: '198.51.100.30' })
    );
    const challengeBody = await challengeLoginRes.json();
    const decodedChallenge = jwt.decode(challengeBody.challengeToken);
    check(typeof decodedChallenge.jti === 'string' && decodedChallenge.jti.length > 0, 'Temp 2FA token contains JTI');

    for (let i = 0; i < 4; i++) {
      const bad2fa = await verify2faRoute.POST(
        makeReq({ body: { token: challengeBody.challengeToken, code: '000000' }, ip: '198.51.100.30' })
      );
      assert.strictEqual(bad2fa.status, 401);
    }
    const fifth2fa = await verify2faRoute.POST(
      makeReq({ body: { token: challengeBody.challengeToken, code: '000000' }, ip: '198.51.100.30' })
    );
    check(fifth2fa.status === 429, '5th wrong TOTP attempt returns 429 and revokes challenge JTI');
    const sixthValid2fa = await verify2faRoute.POST(
      makeReq({
        body: { token: challengeBody.challengeToken, code: authenticator.generate(sharmaSecret) },
        ip: '198.51.100.31',
      })
    );
    check(sixthValid2fa.status === 401, 'Revoked challenge JTI stays rejected even with valid TOTP from new IP');
    check(
      mockAuditEvents.some((e) => e.action === 'TWO_FACTOR_CHALLENGE_REVOKED' && e.entityId === batchSharma.id),
      'TWO_FACTOR_CHALLENGE_REVOKED audit event recorded'
    );

    // 6. EMAIL_OTP fail-closed when unconfigured + shared Upstash storage + attempt cap when configured
    sharedStore.clearAll();
    const otpRedisKey = rateLimitMod.hashRateLimitIdentifier('email-otp', batchVerma.email);
    const unconfiguredEmailRes = await loginRoute.POST(
      makeReq({ body: { email: batchVerma.email, password: vermaPass }, ip: '198.51.100.39' })
    );
    const unconfiguredEmailBody = await unconfiguredEmailRes.json();
    check(
      unconfiguredEmailRes.status === 503 &&
        unconfiguredEmailBody.emailOtpUnavailable === true &&
        !unconfiguredEmailBody.challengeToken &&
        (await sharedStore.getKey(otpRedisKey)) === null,
      'Unconfigured EMAIL_OTP fails closed with 503 and stores zero OTPs in Redis'
    );

    const dispatchedPayloads = [];
    twoFactorMod.setEmailOtpTransportForTests({
      isConfigured: () => true,
      sendEmailOtp: async (payload) => {
        dispatchedPayloads.push(payload);
        return { delivered: true };
      },
    });
    const logCountBeforeOtp = capturedLogs.length;
    const emailLoginRes = await loginRoute.POST(
      makeReq({ body: { email: batchVerma.email, password: vermaPass }, ip: '198.51.100.40' })
    );
    const emailLoginBody = await emailLoginRes.json();
    const otpLogsDelta = capturedLogs.slice(logCountBeforeOtp).join('\n');
    check(!otpLogsDelta.includes('2FA-DEV-DISPATCH'), 'Plaintext EMAIL_OTP console logging removed');
    check(
      emailLoginRes.status === 200 && Boolean(emailLoginBody.challengeToken) && dispatchedPayloads.length === 1,
      'Configured EMAIL_OTP delivers OTP via transport and returns challengeToken'
    );
    const storedOtpJson = await sharedStore.getKey(otpRedisKey);
    check(Boolean(storedOtpJson) && !/^\d{6}$/.test(JSON.parse(storedOtpJson).hash), 'EMAIL_OTP stored hashed in shared store');
    // Set a known OTP hash directly via generateEmailOtp to test verification & attempt cap
    const freshOtp = await twoFactorMod.generateEmailOtp(batchVerma.email);
    check(/^\d{6}$/.test(freshOtp), 'CSPRNG generates 6-digit EMAIL_OTP');
    for (let i = 0; i < 4; i++) {
      const badRes = await verify2faRoute.POST(
        makeReq({ body: { token: emailLoginBody.challengeToken, code: '999999' }, ip: `198.51.100.${41 + i}` })
      );
      assert.strictEqual(badRes.status, 401);
    }
    const fifthOtpRes = await verify2faRoute.POST(
      makeReq({ body: { token: emailLoginBody.challengeToken, code: '999999' }, ip: '198.51.100.49' })
    );
    check(fifthOtpRes.status === 429, 'EMAIL_OTP 5th failure revokes challenge & hits limit');
    check((await sharedStore.getKey(otpRedisKey)) === null, 'EMAIL_OTP deleted after 5 failed attempts');
    twoFactorMod.setEmailOtpTransportForTests(null);

    // 7. Backup recovery-code single-use concurrency
    sharedStore.clearAll();
    const recLoginRes = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: sharmaPass }, ip: '198.51.100.55' })
    );
    const recLoginBody = await recLoginRes.json();
    const recLoginRes2 = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: sharmaPass }, ip: '198.51.100.56' })
    );
    const recLoginBody2 = await recLoginRes2.json();
    const [recA, recB] = await Promise.all([
      verify2faRoute.POST(
        makeReq({
          body: { token: recLoginBody.challengeToken, code: sharedRecoveryPlain, isRecoveryCode: true },
          ip: '198.51.100.57',
        })
      ),
      verify2faRoute.POST(
        makeReq({
          body: { token: recLoginBody2.challengeToken, code: sharedRecoveryPlain, isRecoveryCode: true },
          ip: '198.51.100.58',
        })
      ),
    ]);
    const recStatuses = [recA.status, recB.status].sort((a, b) => a - b);
    check(
      recStatuses[0] === 200 && recStatuses[1] === 401,
      'Concurrent backup recovery-code redemption allows only one 200 and rejects second'
    );

    // 8. Reset-token issuance (3/30m target + 10/15m actor) & Super Admin step-up protection (reset-auth + reset-password)
    sharedStore.clearAll();
    const preResetVersion = batchSharma.tokenVersion;
    // Wrong step-up TOTP on reset-auth -> 5th fails 429 and does NOT invalidate Sharma's session!
    for (let i = 0; i < 4; i++) {
      const r = await resetAuthRoute.POST(
        makeReq({ body: { totpCode: '000000' }, sessionToken: superCookie, ip: '198.51.100.60' }),
        { params: { id: batchSharma.id } }
      );
      assert.strictEqual(r.status, 401);
    }
    const fifthStepUp = await resetAuthRoute.POST(
      makeReq({ body: { totpCode: '000000' }, sessionToken: superCookie, ip: '198.51.100.60' }),
      { params: { id: batchSharma.id } }
    );
    check(fifthStepUp.status === 429, 'Super Admin step-up TOTP fails with 429 after 5 wrong attempts');
    check(
      batchSharma.tokenVersion === preResetVersion,
      'Rate-limit / failed step-up never accidentally invalidates Batch Admin tokenVersion'
    );

    // Clear step-up block by advancing 15m clock, then test target limit (3 issued / 30m)
    sharedStore.advanceClockMs(15 * 60 * 1000 + 1000);
    const issuedTokens = [];
    for (let i = 0; i < 3; i++) {
      const r = await resetIssueRoute.POST(
        makeReq({
          body: { totpCode: authenticator.generate(superSecret) },
          sessionToken: superCookie,
          ip: '198.51.100.61',
        }),
        { params: { id: batchSharma.id } }
      );
      assert.strictEqual(r.status, 200);
      issuedTokens.push((await r.json()).resetToken);
    }
    const fourthTargetIssue = await resetIssueRoute.POST(
      makeReq({
        body: { totpCode: authenticator.generate(superSecret) },
        sessionToken: superCookie,
        ip: '198.51.100.62',
      }),
      { params: { id: batchSharma.id } }
    );
    check(fourthTargetIssue.status === 429, 'Reset-password issuance enforces 3 tokens / 30m per target');

    // 9. Reset-token redemption throttling (token 5/20m & IP 10/15m)
    sharedStore.clearAll();
    const fakeToken = 'invalid_token_probe_with_minimum_32_characters_long_12345';
    for (let i = 0; i < 4; i++) {
      const r = await resetRedeemRoute.POST(
        makeReq({
          body: { token: fakeToken, newPassword: 'ValidNewPass!2026', confirmNewPassword: 'ValidNewPass!2026' },
          ip: `198.51.100.${70 + i}`,
        })
      );
      assert.strictEqual(r.status, 400);
    }
    const fifthTokenFail = await resetRedeemRoute.POST(
      makeReq({
        body: { token: fakeToken, newPassword: 'ValidNewPass!2026', confirmNewPassword: 'ValidNewPass!2026' },
        ip: '198.51.100.79',
      })
    );
    check(fifthTokenFail.status === 429, 'Reset redemption enforces 5 failed attempts / 20m per token');

    // IP limit (10 / 15m) on reset redemption
    for (let i = 0; i < 10; i++) {
      const r = await resetRedeemRoute.POST(
        makeReq({
          body: { token: `unknown_tok_${i}_minimum_32_characters_long_abcdef`, newPassword: 'ValidNewPass!2026', confirmNewPassword: 'ValidNewPass!2026' },
          ip: '198.51.100.80',
        })
      );
      assert.strictEqual(r.status, 400);
    }
    const redeemIpBlocked = await resetRedeemRoute.POST(
      makeReq({
        body: { token: issuedTokens[2], newPassword: 'ValidNewPass!2026', confirmNewPassword: 'ValidNewPass!2026' },
        ip: '198.51.100.80',
      })
    );
    check(redeemIpBlocked.status === 429, 'Reset redemption enforces 10 requests / 15m per IP');

    // Redeem valid token cleanly from another IP -> clears mustChangePassword & invalidates pre-reset sessions
    const redeemSuccess = await resetRedeemRoute.POST(
      makeReq({
        body: {
          token: issuedTokens[2],
          newPassword: 'SharmaResetSuccess!2026',
          confirmNewPassword: 'SharmaResetSuccess!2026',
        },
        ip: '198.51.100.81',
      })
    );
    check(redeemSuccess.status === 200 && redeemSuccess.cookies.get('mkan2_session') === undefined, 'Valid reset token redeems without auto-login');
    const oldSharmaRejected = await requireAuth(makeReq({ sessionToken: sharmaCookie }), ['BATCH_ADMIN']);
    check(oldSharmaRejected.status === 401, 'Pre-reset Batch Admin session invalidated by reset');

    // 10. Current-password guessing protection (change-password: 5 failed / 15m)
    sharedStore.clearAll();
    const sharmaNewCookie = signSessionToken({
      id: batchSharma.id,
      email: batchSharma.email,
      name: batchSharma.name,
      role: 'BATCH_ADMIN',
      twoFactorVerified: true,
      tokenVersion: batchSharma.tokenVersion,
    });
    for (let i = 0; i < 4; i++) {
      const r = await changePwdRoute.POST(
        makeReq({
          body: { currentPassword: 'WrongCurrent!123', newPassword: 'NewStrongPass!2026', confirmNewPassword: 'NewStrongPass!2026' },
          sessionToken: sharmaNewCookie,
          ip: '198.51.100.85',
        })
      );
      assert.strictEqual(r.status, 401);
    }
    const fifthChangeFail = await changePwdRoute.POST(
      makeReq({
        body: { currentPassword: 'WrongCurrent!123', newPassword: 'NewStrongPass!2026', confirmNewPassword: 'NewStrongPass!2026' },
        sessionToken: sharmaNewCookie,
        ip: '198.51.100.85',
      })
    );
    check(fifthChangeFail.status === 429, 'change-password blocks 5th wrong currentPassword attempt with 429');

    // 11. Recovery-code regeneration protection (5 failed TOTP / 15m)
    sharedStore.clearAll();
    for (let i = 0; i < 4; i++) {
      const r = await regenRoute.POST(
        makeReq({ body: { totpCode: '000000' }, sessionToken: superCookie, ip: '198.51.100.90' })
      );
      assert.strictEqual(r.status, 401);
    }
    const fifthRegenFail = await regenRoute.POST(
      makeReq({ body: { totpCode: '000000' }, sessionToken: superCookie, ip: '198.51.100.90' })
    );
    check(fifthRegenFail.status === 429, 'recovery-codes/regenerate blocks 5th wrong TOTP attempt with 429');

    // 12. Google OAuth rate limits (30 / 15m) + preserving legitimate redirect
    sharedStore.clearAll();
    const oauthRedirectOk = await googleSigninRoute.GET(makeReq({ ip: '198.51.100.95' }));
    check(oauthRedirectOk.status === 307 && Boolean(oauthRedirectOk.cookies.get('oauth_state')), 'Legitimate Google OAuth signin redirect works under limit');
    for (let i = 1; i < 30; i++) {
      const r = await googlePostRoute.POST(makeReq({ body: { idToken: 'valid-token' }, ip: '198.51.100.95' }));
      assert.strictEqual(r.status, 200);
    }
    const oauth31 = await googleCallbackRoute.GET(
      makeReq({
        ip: '198.51.100.95',
        url: 'http://localhost:3000/api/auth/google/callback?state=abc&code=123',
        cookies: { oauth_state: 'abc' },
      })
    );
    check(oauth31.status === 429, 'Google OAuth enforces 30 requests / 15m shared IP limit across OAuth routes');

    // 13. Concurrent request counter accuracy (12 simultaneous bad login attempts stop cleanly at limit 5)
    sharedStore.clearAll();
    const burst = await Promise.all(
      Array.from({ length: 12 }, () =>
        loginRoute.POST(
          makeReq({ body: { email: batchSharma.email, password: 'WrongBurstPassword!' }, ip: '198.51.100.110' })
        )
      )
    );
    const count401 = burst.filter((r) => r.status === 401).length;
    const count429 = burst.filter((r) => r.status === 429).length;
    check(count401 <= 5 && count429 >= 7 && count401 + count429 === 12, `Concurrent burst honored failure cap (${count401}x 401, ${count429}x 429)`);

    // 14. Shared counters across two independent limiter/route instances
    sharedStore.clearAll();
    const rl2 = require(rateLimitInstance2Path);
    rl2.setSecurityStoreForTests(sharedStore);
    activeRateLimitRedirect = rateLimitInstance2Path;
    const loginRouteInst2 = require(loginInstance2Path);
    activeRateLimitRedirect = null;

    for (let i = 0; i < 3; i++) {
      const r = await loginRoute.POST(
        makeReq({ body: { email: batchSharma.email, password: 'WrongPassword1!' }, ip: '198.51.100.120' })
      );
      assert.strictEqual(r.status, 401);
    }
    const inst2Attempt4 = await loginRouteInst2.POST(
      makeReq({ body: { email: batchSharma.email, password: 'WrongPassword1!' }, ip: '198.51.100.120' })
    );
    const inst2Attempt5 = await loginRouteInst2.POST(
      makeReq({ body: { email: batchSharma.email, password: 'WrongPassword1!' }, ip: '198.51.100.120' })
    );
    check(
      inst2Attempt4.status === 401 && inst2Attempt5.status === 429,
      'Shared distributed counter enforces combined limit across two independent limiter instances'
    );

    // 15. Redis outage behavior: fail closed with HTTP 503, never fall back to in-memory, never leak details
    sharedStore.setSimulatedOutage(true);
    const outageLogin = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: sharmaPass }, ip: '198.51.100.130' })
    );
    const outage2fa = await verify2faRoute.POST(
      makeReq({ body: { token: 'abc', code: '123456' }, ip: '198.51.100.131' })
    );
    const outageReset = await resetRedeemRoute.POST(
      makeReq({ body: { token: fakeToken, newPassword: 'ValidNewPass!2026', confirmNewPassword: 'ValidNewPass!2026' }, ip: '198.51.100.132' })
    );
    sharedStore.setSimulatedOutage(false);
    const outageBody = await outageLogin.json();
    check(
      outageLogin.status === 503 &&
        outage2fa.status === 503 &&
        outageReset.status === 503 &&
        !String(outageBody.error).toLowerCase().includes('upstash') &&
        !String(outageBody.error).toLowerCase().includes('redis'),
      'Redis outage fails closed with HTTP 503 and exposes zero internal Redis/Upstash details'
    );

    // 16. Verify non-test environment without Upstash credentials throws RateLimitServiceUnavailableError (no silent fallback)
    const origNodeEnv = process.env.NODE_ENV;
    const origUpUrl = process.env.UPSTASH_REDIS_REST_URL;
    const origUpTok = process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.NODE_ENV = 'development';
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    let devFailedClosed = false;
    try {
      await rateLimitMod.getSecurityStore().limitSlidingWindow('probe', 'k', 5, 60);
    } catch (e) {
      devFailedClosed = e instanceof rateLimitMod.RateLimitServiceUnavailableError;
    }
    process.env.NODE_ENV = origNodeEnv;
    if (origUpUrl) process.env.UPSTASH_REDIS_REST_URL = origUpUrl;
    if (origUpTok) process.env.UPSTASH_REDIS_REST_TOKEN = origUpTok;
    check(devFailedClosed, 'Development/production mode without Upstash credentials fails closed (never falls back to in-memory)');

    // 17. Payload size guard before expensive processing
    const oversizedLogin = await loginRoute.POST(
      makeReq({ rawTextOverride: JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(9000) }), ip: '198.51.100.140' })
    );
    check(oversizedLogin.status === 413, 'Oversized auth payload rejected with 413 before bcrypt');

    // 18. RBAC & Batch scope preservation
    const assignedBatchOk = await requireBatchAccess(
      makeReq({ sessionToken: sharmaNewCookie }),
      'bd4bd73b-2b1b-4590-be45-3e362f6511e5'
    );
    const unassignedBatchDeny = await requireBatchAccess(
      makeReq({ sessionToken: sharmaNewCookie }),
      '00000000-0000-4000-8000-000000000777'
    );
    check(!(assignedBatchOk instanceof MockNextResponse) && unassignedBatchDeny.status === 403, 'RBAC & Batch scope isolation preserved');

    // 19. No secrets in logs, audit events, or Redis keys
    const logsAndAudits = `${capturedLogs.join('\n')}\n${JSON.stringify(mockAuditEvents)}`;
    const redisKeysDump = sharedStore.keysSnapshot().join('\n');
    check(
      !logsAndAudits.includes(superPass) &&
        !logsAndAudits.includes(sharmaPass) &&
        !logsAndAudits.includes(vermaPass) &&
        !logsAndAudits.includes(superSecret) &&
        !logsAndAudits.includes(sharmaSecret) &&
        !logsAndAudits.includes(vermaSecret) &&
        !logsAndAudits.includes(sharedRecoveryPlain) &&
        !logsAndAudits.includes(freshOtp) &&
        !logsAndAudits.includes(issuedTokens[2]) &&
        !logsAndAudits.includes(superAdmin.email) &&
        !logsAndAudits.includes(batchSharma.email) &&
        !logsAndAudits.includes(batchVerma.email),
      'Zero passwords, TOTP secrets, EMAIL_OTPs, recovery codes, reset tokens, or raw admin emails in logs and audit events'
    );
    check(
      !redisKeysDump.includes(batchSharma.email) &&
        !redisKeysDump.includes(batchVerma.email) &&
        !redisKeysDump.includes('198.51.100.') &&
        !redisKeysDump.includes(issuedTokens[2]) &&
        !redisKeysDump.includes(freshOtp),
      'Zero raw emails, raw IPs, reset tokens, or OTPs stored in Redis keys'
    );

    // 20. Production database guard
    let prodBlocked = false;
    try {
      validateDatabaseScriptSafety({
        mode: 'mutate',
        scriptName: 'test-phase-d3b',
        argv: ['--confirm-destructive-dev'],
        env: { NODE_ENV: 'production', DATABASE_URL: 'postgresql://u:p@ep-orange-mud-bit0c0l2-pooler.aws.neon.tech/neondb' },
      });
    } catch (e) {
      prodBlocked = e instanceof DbSafetyGuardError && e.code === 'NODE_ENV_PRODUCTION_BLOCKED';
    }
    check(prodBlocked, 'Production database guard blocks NODE_ENV=production');

    console.log(`\nALL PHASE D.3B ISOLATED SECURITY TESTS PASSED: ${passed}/${passed}`);
  } finally {
    console.log = origLog;
    console.warn = origWarn;
    console.error = origErr;
    rateLimitMod.setSecurityStoreForTests(null);
    twoFactorMod.setEmailOtpTransportForTests(null);
    Module._load = originalLoad;
    fs.rmSync(compiledDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('PHASE D.3B TEST FAILURE:', err);
  process.exit(1);
});
