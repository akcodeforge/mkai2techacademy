/**
 * Isolated Security & Integration Test Suite — Phase D.2 Batch Admin Password Reset
 *
 * Compiles and exercises the real TypeScript auth/session/RBAC/audit/API route handlers
 * against an isolated in-memory transactional store (never touching Neon DEV or Production)
 * plus real `scripts/_dbGuard.js` production-blocking verification.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');
const Module = require('module');
const ts = require('typescript');
const bcrypt = require('bcryptjs');
const { authenticator } = require('otplib');

const repoRoot = path.resolve(__dirname, '..');
const { validateDatabaseScriptSafety, DbSafetyGuardError } = require(
  path.join(repoRoot, 'scripts', '_dbGuard.js')
);

process.env.NEXTAUTH_SECRET = 'isolated_phase_d2_test_jwt_secret_minimum_32_bytes_99';
process.env.ADMIN_2FA_ENCRYPTION_KEY =
  'A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718293A4B5C6D7E8F90';
process.env.NODE_ENV = 'test';

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d2-tests-'));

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
  adminPasswordReset: transpileFile(
    'src/lib/auth/adminPasswordReset.ts',
    'adminPasswordReset.js'
  ),
  clientIp: transpileFile('src/lib/auth/clientIp.ts', 'clientIp.js'),
  rateLimit: transpileFile('src/lib/auth/rateLimit.ts', 'rateLimit.js'),
  stepUpTotp: transpileFile('src/lib/auth/stepUpTotp.ts', 'stepUpTotp.js'),
  session: transpileFile('src/lib/auth/session.ts', 'session.js'),
  rbac: transpileFile('src/lib/auth/rbac.ts', 'rbac.js'),
  twoFactor: transpileFile('src/lib/auth/twoFactor.ts', 'twoFactor.js'),
  auditLogger: transpileFile('src/lib/audit/auditLogger.ts', 'auditLogger.js'),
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
  changePassword: transpileFile(
    'src/app/api/admin/account/change-password/route.ts',
    'changePassword.js'
  ),
  resetAuth: transpileFile(
    'src/app/api/admin/super/admins/[id]/reset-auth/route.ts',
    'resetAuth.js'
  ),
  adminList: transpileFile('src/app/api/admin/super/admins/route.ts', 'adminList.js'),
};

// In-memory transactional DB double matching exact Prisma queries used by routes
const mockUsers = new Map();
const mockProfiles = new Map();
const mockResetTokens = new Map();
const mockBatchAssignments = [];
const mockAuditEvents = [];
let mockCookieStoreValue = null;
let forceAuditFailure = false;

function cloneArr(val) {
  return Array.isArray(val) ? [...val] : val;
}

function projectProfile(prof, select) {
  if (!prof) return null;
  if (!select) return { ...prof };
  const out = {};
  for (const [k, v] of Object.entries(select)) {
    if (v) out[k] = prof[k];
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
  if (selectOrInclude.select || selectOrInclude.include) {
    // Handle `{ select: ... }` nested shape or plain object
    const target = selectOrInclude.select || selectOrInclude;
    for (const [k, v] of Object.entries(target)) {
      if (!v) continue;
      if (k === 'adminProfile') {
        out.adminProfile = projectProfile(prof, v.select || null);
      } else {
        out[k] = cloneArr(u[k]);
      }
    }
    return out;
  }
  for (const [k, v] of Object.entries(selectOrInclude)) {
    if (!v) continue;
    if (k === 'adminProfile') {
      out.adminProfile = projectProfile(prof, v.select || null);
    } else {
      out[k] = cloneArr(u[k]);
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

function applyDataUpdate(targetObj, data) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && 'increment' in v) {
      targetObj[k] = (typeof targetObj[k] === 'number' ? targetObj[k] : 0) + v.increment;
    } else {
      targetObj[k] = cloneArr(v);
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
          const cloned = { ...u };
          if (include.adminProfile) {
            const p = profilesMap.get(u.id) || null;
            cloned.adminProfile = p ? { ...p } : null;
          }
          return cloned;
        }
        return projectUser(u, select, profilesMap);
      },
      findMany: async ({ where, select, orderBy }) => {
        const list = [...usersMap.values()].filter((u) => matchesWhere(u, where));
        if (Array.isArray(orderBy)) {
          list.sort((a, b) => a.role.localeCompare(b.role) || a.email.localeCompare(b.email));
        }
        return list.map((u) => projectUser(u, select, profilesMap));
      },
      count: async ({ where }) => {
        return [...usersMap.values()].filter((u) => matchesWhere(u, where)).length;
      },
      update: async ({ where, data, select }) => {
        const u = usersMap.get(where.id);
        if (!u) throw new Error('User not found');
        applyDataUpdate(u, data);
        return select ? projectUser(u, select, profilesMap) : { ...u };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const u of usersMap.values()) {
          if (matchesWhere(u, where)) {
            applyDataUpdate(u, data);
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
      findFirst: async ({ where }) => {
        return (
          batchAssigns.find(
            (a) => a.batchId === where.batchId && a.userId === where.adminProfile?.userId
          ) || null
        );
      },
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
            applyDataUpdate(t, data);
            count++;
          }
        }
        return { count };
      },
    },
    auditEvent: {
      create: async ({ data }) => {
        if (forceAuditFailure) {
          throw new Error('SIMULATED_AUDIT_FAILURE');
        }
        const ev = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        auditsArr.push(ev);
        return ev;
      },
    },
    $transaction: async (fn) => {
      // Snapshot/rollback transactional isolation
      const snapUsers = new Map(
        [...usersMap.entries()].map(([k, v]) => [k, { ...v, recoveryCodes: cloneArr(v.recoveryCodes) }])
      );
      const snapProfiles = new Map([...profilesMap.entries()].map(([k, v]) => [k, { ...v }]));
      const snapTokens = new Map([...tokensMap.entries()].map(([k, v]) => [k, { ...v }]));
      const snapAuditsLen = auditsArr.length;
      try {
        return await fn(buildDbClient(usersMap, profilesMap, tokensMap, batchAssigns, auditsArr));
      } catch (err) {
        for (const [k, snapV] of snapUsers.entries()) {
          const cur = usersMap.get(k);
          if (cur) Object.assign(cur, snapV);
          else usersMap.set(k, snapV);
        }
        for (const k of [...usersMap.keys()]) {
          if (!snapUsers.has(k)) usersMap.delete(k);
        }
        for (const [k, snapV] of snapProfiles.entries()) {
          const cur = profilesMap.get(k);
          if (cur) Object.assign(cur, snapV);
          else profilesMap.set(k, snapV);
        }
        for (const k of [...profilesMap.keys()]) {
          if (!snapProfiles.has(k)) profilesMap.delete(k);
        }
        tokensMap.clear();
        for (const [k, v] of snapTokens.entries()) tokensMap.set(k, v);
        auditsArr.length = snapAuditsLen;
        throw err;
      }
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
    };
  }
  static json(bodyObj, init = {}) {
    return new MockNextResponse(bodyObj, init);
  }
  async json() {
    return this._body;
  }
}

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'next/server') {
    return { NextResponse: MockNextResponse, NextRequest: class {} };
  }
  if (request === 'next/headers') {
    return {
      cookies: () => ({
        get: (name) =>
          name === 'mkan2_session' && mockCookieStoreValue ? { value: mockCookieStoreValue } : undefined,
      }),
    };
  }
  if (request === '@prisma/client') {
    return { Prisma: { JsonNull: null } };
  }
  if (request === '@/lib/prisma') return prismaDouble;
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/auth/passwordPolicy') return require(compiled.passwordPolicy);
  if (request === '@/lib/auth/adminPasswordReset') return require(compiled.adminPasswordReset);
  if (request === '@/lib/auth/clientIp') return require(compiled.clientIp);
  if (request === '@/lib/auth/rateLimit') return require(compiled.rateLimit);
  if (request === '@/lib/auth/stepUpTotp') return require(compiled.stepUpTotp);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/rbac') return require(compiled.rbac);
  if (request === '@/lib/auth/twoFactor') return require(compiled.twoFactor);
  if (request === '@/lib/audit/auditLogger') return require(compiled.auditLogger);
  if (!request.startsWith('.') && !path.isAbsolute(request) && !request.startsWith('node:')) {
    try {
      return originalLoad.call(this, require.resolve(request, { paths: [repoRoot] }), parent, isMain);
    } catch {
      // Fallback to default loader
    }
  }
  return originalLoad.apply(this, arguments);
};

let reqCounter = 1;
function makeReq(bodyObj, sessionToken = null, customIp = null) {
  const ipAddr = customIp || `10.0.${Math.floor(reqCounter / 200) % 250}.${(reqCounter++ % 200) + 1}`;
  return {
    json: async () => bodyObj,
    cookies: {
      get: (name) => (name === 'mkan2_session' && sessionToken ? { value: sessionToken } : undefined),
    },
    headers: {
      get: (k) => (k === 'user-agent' ? 'PhaseD2IsolatedTest/1.0' : null),
    },
    ip: ipAddr,
  };
}

let passed = 0;
function check(cond, name) {
  assert(cond, `Assertion failed: ${name}`);
  console.log(`  PASS: ${name}`);
  passed++;
}

async function runTests() {
  console.log('=== Phase D.2 Batch Admin Password Reset Isolated Security Tests ===');

  const rateLimitMod = require(compiled.rateLimit);
  rateLimitMod.setSecurityStoreForTests(rateLimitMod.createTestDistributedStore());

  const { signSessionToken } = require(compiled.session);
  const { requireAuth, getActiveSessionUser, requireBatchAccess } = require(compiled.rbac);
  const { encryptTotpSecret } = require(compiled.twoFactor);
  const { hashPasswordResetToken } = require(compiled.adminPasswordReset);
  const issueRoute = require(compiled.resetPasswordIssue);
  const redeemRoute = require(compiled.resetPasswordRedeem);
  const loginRoute = require(compiled.adminLogin);
  const verify2faRoute = require(compiled.admin2faVerify);
  const changePwdRoute = require(compiled.changePassword);
  const resetAuthRoute = require(compiled.resetAuth);
  const adminListRoute = require(compiled.adminList);

  const superTotpSecret = authenticator.generateSecret();
  const sharmaTotpSecret = authenticator.generateSecret();

  const superAdmin = {
    id: 'bcb48785-c4a6-48e3-b3bc-51821d0ea5e9',
    email: 'admin@mkai2techacademy.com',
    name: 'Super Administrator',
    role: 'SUPER_ADMIN',
    isActive: true,
    deletedAt: null,
    twoFactorEnabled: true,
    twoFactorMethod: 'AUTHENTICATOR_APP',
    twoFactorSecret: encryptTotpSecret(superTotpSecret),
    recoveryCodes: [],
    tokenVersion: 3,
    mustChangePassword: false,
  };
  const secondSuperAdmin = {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'co.super@mkai2techacademy.com',
    name: 'Co Super Admin',
    role: 'SUPER_ADMIN',
    isActive: true,
    deletedAt: null,
    twoFactorEnabled: true,
    twoFactorMethod: 'AUTHENTICATOR_APP',
    twoFactorSecret: encryptTotpSecret(authenticator.generateSecret()),
    recoveryCodes: [],
    tokenVersion: 0,
    mustChangePassword: false,
  };
  const sharmaOldPassword = 'OldSharmaPassword!2026';
  const batchAdminSharma = {
    id: '39076508-8bb6-402e-bb40-09bb33eaab19',
    email: 'teacher.sharma@mkai2techacademy.com',
    name: 'Prof. Rajesh Sharma',
    role: 'BATCH_ADMIN',
    isActive: true,
    deletedAt: null,
    twoFactorEnabled: false,
    twoFactorMethod: 'AUTHENTICATOR_APP',
    twoFactorSecret: null,
    recoveryCodes: [],
    tokenVersion: 1,
    mustChangePassword: false,
  };
  const inactiveBatchAdmin = {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'inactive.teacher@mkai2techacademy.com',
    name: 'Inactive Teacher',
    role: 'BATCH_ADMIN',
    isActive: false,
    deletedAt: null,
    twoFactorEnabled: false,
    twoFactorMethod: null,
    twoFactorSecret: null,
    recoveryCodes: [],
    tokenVersion: 0,
    mustChangePassword: false,
  };
  const deletedBatchAdmin = {
    id: '44444444-4444-4444-8444-444444444444',
    email: 'deleted.teacher@mkai2techacademy.com',
    name: 'Deleted Teacher',
    role: 'BATCH_ADMIN',
    isActive: true,
    deletedAt: new Date(),
    twoFactorEnabled: false,
    twoFactorMethod: null,
    twoFactorSecret: null,
    recoveryCodes: [],
    tokenVersion: 0,
    mustChangePassword: false,
  };
  const studentUser = {
    id: '55555555-5555-4555-8555-555555555555',
    email: 'student@example.com',
    name: 'Student User',
    role: 'STUDENT',
    isActive: true,
    deletedAt: null,
    twoFactorEnabled: false,
    twoFactorMethod: null,
    twoFactorSecret: null,
    recoveryCodes: [],
    tokenVersion: 0,
    mustChangePassword: false,
  };

  for (const u of [
    superAdmin,
    secondSuperAdmin,
    batchAdminSharma,
    inactiveBatchAdmin,
    deletedBatchAdmin,
    studentUser,
  ]) {
    mockUsers.set(u.id, u);
  }
  mockProfiles.set(superAdmin.id, {
    id: 'prof-super',
    userId: superAdmin.id,
    phone: bcrypt.hashSync('SuperAdminCurrent!2026', 12),
  });
  mockProfiles.set(secondSuperAdmin.id, {
    id: 'prof-super-2',
    userId: secondSuperAdmin.id,
    phone: bcrypt.hashSync('SecondSuperCurrent!2026', 12),
  });
  mockProfiles.set(batchAdminSharma.id, {
    id: 'f3ae72d1-fe8a-4630-b00b-77d6e0ff8cfa',
    userId: batchAdminSharma.id,
    phone: bcrypt.hashSync(sharmaOldPassword, 10),
  });
  mockProfiles.set(inactiveBatchAdmin.id, {
    id: 'prof-inactive',
    userId: inactiveBatchAdmin.id,
    phone: bcrypt.hashSync('InactivePass!2026', 10),
  });
  mockProfiles.set(deletedBatchAdmin.id, {
    id: 'prof-deleted',
    userId: deletedBatchAdmin.id,
    phone: bcrypt.hashSync('DeletedPass!2026', 10),
  });
  mockBatchAssignments.push({
    userId: batchAdminSharma.id,
    batchId: 'bd4bd73b-2b1b-4590-be45-3e362f6511e5', // JEE Master Batch 2027
  });

  const superCookie = signSessionToken({
    id: superAdmin.id,
    email: superAdmin.email,
    name: superAdmin.name,
    role: 'SUPER_ADMIN',
    twoFactorVerified: true,
    tokenVersion: superAdmin.tokenVersion,
  });
  const superUnverified2faCookie = signSessionToken({
    id: superAdmin.id,
    email: superAdmin.email,
    name: superAdmin.name,
    role: 'SUPER_ADMIN',
    twoFactorVerified: false,
    tokenVersion: superAdmin.tokenVersion,
  });
  const sharmaPreResetCookie = signSessionToken({
    id: batchAdminSharma.id,
    email: batchAdminSharma.email,
    name: batchAdminSharma.name,
    role: 'BATCH_ADMIN',
    twoFactorVerified: true,
    tokenVersion: batchAdminSharma.tokenVersion,
  });

  // 1. Unauthenticated request rejected
  const unauthRes = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }),
    { params: { id: batchAdminSharma.id } }
  );
  check(unauthRes.status === 401, 'Unauthenticated password reset issuance rejected (401)');

  // 2. Batch Admin attempting to issue reset rejected
  const batchAttemptRes = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, sharmaPreResetCookie),
    { params: { id: inactiveBatchAdmin.id } }
  );
  check(batchAttemptRes.status === 403, 'Batch Admin attempting password reset issuance rejected (403)');

  // 3. Super Admin without verified 2FA rejected + wrong step-up TOTP rejected
  const no2faRes = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superUnverified2faCookie),
    { params: { id: batchAdminSharma.id } }
  );
  check(no2faRes.status === 401, 'Super Admin without verified 2FA rejected (401)');

  const wrongStepUpReq = makeReq({ totpCode: '000000' }, superCookie);
  const wrongStepUpRes = await issueRoute.POST(wrongStepUpReq, {
    params: { id: batchAdminSharma.id },
  });
  check(wrongStepUpRes.status === 401, 'Wrong step-up TOTP code rejected (401)');

  // 4. Self-reset rejection
  const selfResetRes = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: superAdmin.id } }
  );
  check(selfResetRes.status === 403, 'Super Admin self-reset rejected (403)');

  // 5. Super Admin target rejection
  const superTargetRes = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: secondSuperAdmin.id } }
  );
  check(superTargetRes.status === 403, 'Targeting another Super Admin rejected (403)');

  // 6. Inactive, soft-deleted, student, and unknown targets rejected
  const inactiveTargetRes = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: inactiveBatchAdmin.id } }
  );
  check(inactiveTargetRes.status === 403, 'Inactive Batch Admin target rejected (403)');

  const deletedTargetRes = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: deletedBatchAdmin.id } }
  );
  check(deletedTargetRes.status === 403, 'Soft-deleted Batch Admin target rejected (403)');

  const studentTargetRes = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: studentUser.id } }
  );
  check(studentTargetRes.status === 403, 'Student target rejected (403)');

  const unknownTargetRes = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: '99999999-9999-4999-8999-999999999999' } }
  );
  check(unknownTargetRes.status === 404, 'Unknown target rejected (404)');

  // Pre-reset Sharma session works on assigned batch and fails on unassigned batch
  const preBatchOk = await requireBatchAccess(
    makeReq({}, sharmaPreResetCookie),
    'bd4bd73b-2b1b-4590-be45-3e362f6511e5'
  );
  check(!(preBatchOk instanceof MockNextResponse), 'Pre-reset Batch Admin accesses assigned batch');

  const crossBatchDeny = await requireBatchAccess(
    makeReq({}, sharmaPreResetCookie),
    '00000000-0000-4000-8000-000000000999'
  );
  check(crossBatchDeny.status === 403, 'Cross-batch access denied with 403');

  // Pre-reset login creates challenge/setup token tied to old tokenVersion
  const preLoginRes = await loginRoute.POST(
    makeReq({ email: batchAdminSharma.email, password: sharmaOldPassword })
  );
  const preLoginBody = await preLoginRes.json();
  check(preLoginBody.requiresTwoFactorSetup === true, 'Pre-reset login produces 2FA_SETUP temp token');

  // 7. Successful first token issuance
  const issue1Res = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: batchAdminSharma.id } }
  );
  const issue1Body = await issue1Res.json();
  check(issue1Res.status === 200 && issue1Body.success === true, 'First password reset token issued (200)');
  check(
    issue1Res.headers.get('Cache-Control') === 'no-store, no-cache, must-revalidate, private',
    'Issuance response sets Cache-Control: no-store'
  );
  check(typeof issue1Body.resetToken === 'string' && issue1Body.resetToken.length >= 32, 'One-time resetToken returned once');
  check(
    issue1Body.expiresInMinutes >= 15 && issue1Body.expiresInMinutes <= 30,
    'Token expiration configured within 15-30 minutes'
  );
  const token1 = issue1Body.resetToken;
  const token1Hash = hashPasswordResetToken(token1);
  const storedToken1 = [...mockResetTokens.values()].find((t) => t.tokenHash === token1Hash);
  check(Boolean(storedToken1) && storedToken1.tokenHash !== token1, 'Only SHA-256 tokenHash persisted in DB');
  check(batchAdminSharma.mustChangePassword === true, 'mustChangePassword set to true on issuance');
  check(batchAdminSharma.tokenVersion === 2, 'Target tokenVersion incremented on issuance');

  // Admin directory exposes mustChangePassword safely without secrets
  const dirRes = await adminListRoute.GET(makeReq({}, superCookie));
  const dirBody = await dirRes.json();
  const sharmaDirEntry = dirBody.admins.find((a) => a.id === batchAdminSharma.id);
  check(sharmaDirEntry && sharmaDirEntry.mustChangePassword === true, 'Admin directory safely reports mustChangePassword');
  check(!('twoFactorSecret' in sharmaDirEntry) && !('recoveryCodes' in sharmaDirEntry), 'Admin directory excludes secrets/codes');

  // Pre-reset session cookie invalidated immediately (HTTP requireAuth + Server Component getActiveSessionUser)
  const postIssueSessionCheck = await requireAuth(makeReq({}, sharmaPreResetCookie), ['BATCH_ADMIN']);
  check(postIssueSessionCheck instanceof MockNextResponse && postIssueSessionCheck.status === 401, 'Pre-reset session invalidated after token issuance');
  mockCookieStoreValue = sharmaPreResetCookie;
  const activeScSession = await getActiveSessionUser({ allowUnverifiedAdmin: true });
  mockCookieStoreValue = null;
  check(activeScSession === null, 'Server component getActiveSessionUser rejects pre-reset session');

  // Login blocked while mustChangePassword === true
  const blockedLoginRes = await loginRoute.POST(
    makeReq({ email: batchAdminSharma.email, password: sharmaOldPassword })
  );
  check(blockedLoginRes.status === 403, 'Login blocked while mustChangePassword is true (403)');

  // Pre-reset 2FA temp token blocked
  const blockedPre2faRes = await verify2faRoute.POST(
    makeReq({ token: preLoginBody.setupToken, code: authenticator.generate(sharmaTotpSecret) })
  );
  check(blockedPre2faRes.status === 403 || blockedPre2faRes.status === 401, 'Pre-reset 2FA setup token cannot mint session');

  // 8. Second token issuance invalidates previous unused token
  const issue2Res = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: batchAdminSharma.id } }
  );
  const issue2Body = await issue2Res.json();
  check(issue2Res.status === 200 && issue2Body.resetToken !== token1, 'Second password reset token issued');
  const token2 = issue2Body.resetToken;

  const supersededRedeemRes = await redeemRoute.POST(
    makeReq({
      token: token1,
      newPassword: 'ValidNewPassword!2026',
      confirmNewPassword: 'ValidNewPassword!2026',
    })
  );
  check(supersededRedeemRes.status === 400, 'Superseded previous reset token rejected (400)');

  // 9. Expired token rejection
  const expiredRaw = crypto.randomBytes(32).toString('base64url');
  mockResetTokens.set('expired-tok-id', {
    id: 'expired-tok-id',
    userId: batchAdminSharma.id,
    tokenHash: hashPasswordResetToken(expiredRaw),
    issuedById: superAdmin.id,
    expiresAt: new Date(Date.now() - 60 * 1000),
    usedAt: null,
    createdAt: new Date(Date.now() - 30 * 60 * 1000),
  });
  const expiredRedeemRes = await redeemRoute.POST(
    makeReq({
      token: expiredRaw,
      newPassword: 'ValidNewPassword!2026',
      confirmNewPassword: 'ValidNewPassword!2026',
    })
  );
  check(expiredRedeemRes.status === 400, 'Expired reset token rejected (400)');

  // 10. Invalid / malformed token rejection
  const invalidTokenRes = await redeemRoute.POST(
    makeReq({
      token: 'not-a-real-token-string-with-length-over-32-chars',
      newPassword: 'ValidNewPassword!2026',
      confirmNewPassword: 'ValidNewPassword!2026',
    })
  );
  check(invalidTokenRes.status === 400, 'Unknown reset token rejected (400)');

  // 11. Password policy enforcement on redemption
  const shortPwdRes = await redeemRoute.POST(
    makeReq({ token: token2, newPassword: 'Short123!', confirmNewPassword: 'Short123!' })
  );
  check(shortPwdRes.status === 400, 'Password under 12 characters rejected (400)');

  const longBytePwd = 'A'.repeat(73);
  const longPwdRes = await redeemRoute.POST(
    makeReq({ token: token2, newPassword: longBytePwd, confirmNewPassword: longBytePwd })
  );
  check(longPwdRes.status === 400, 'Password exceeding 72 UTF-8 bytes rejected (400)');

  const reuseOldPwdRes = await redeemRoute.POST(
    makeReq({
      token: token2,
      newPassword: sharmaOldPassword,
      confirmNewPassword: sharmaOldPassword,
    })
  );
  check(reuseOldPwdRes.status === 400, 'Reusing previous password rejected (400)');

  // 12. Atomic rollback test when audit write fails inside transaction
  const preFailHash = mockProfiles.get(batchAdminSharma.id).phone;
  const preFailTokenVersion = batchAdminSharma.tokenVersion;
  forceAuditFailure = true;
  const rollbackRes = await redeemRoute.POST(
    makeReq({
      token: token2,
      newPassword: 'ValidNewPassword!2026',
      confirmNewPassword: 'ValidNewPassword!2026',
    })
  );
  forceAuditFailure = false;
  const token2RecBefore = [...mockResetTokens.values()].find(
    (t) => t.tokenHash === hashPasswordResetToken(token2)
  );
  check(rollbackRes.status === 500, 'Transaction aborts on internal audit failure');
  check(token2RecBefore.usedAt === null, 'Atomic rollback preserves unconsumed reset token');
  check(
    mockProfiles.get(batchAdminSharma.id).phone === preFailHash &&
      batchAdminSharma.mustChangePassword === true &&
      batchAdminSharma.tokenVersion === preFailTokenVersion,
    'Atomic rollback restores password hash, mustChangePassword, and tokenVersion'
  );

  // 13. Valid redemption succeeds (cost 12, mustChangePassword=false, tokenVersion++, no session cookie)
  const newSharmaPassword = 'SharmaStrongNewPass#2026';
  const redeemOkRes = await redeemRoute.POST(
    makeReq({
      token: token2,
      newPassword: newSharmaPassword,
      confirmNewPassword: newSharmaPassword,
    })
  );
  const redeemOkBody = await redeemOkRes.json();
  check(redeemOkRes.status === 200 && redeemOkBody.success === true, 'Valid reset token redeemed (200)');
  check(
    redeemOkRes.cookies.get('mkan2_session') === undefined,
    'Redemption does NOT auto-authenticate or set session cookie'
  );
  const updatedHash = mockProfiles.get(batchAdminSharma.id).phone;
  check(updatedHash.startsWith('$2a$12$') || updatedHash.startsWith('$2b$12$'), 'New password hashed with bcrypt cost 12');
  check(bcrypt.compareSync(newSharmaPassword, updatedHash), 'New password verifies against stored hash');
  check(batchAdminSharma.mustChangePassword === false, 'mustChangePassword cleared after redemption');
  check(batchAdminSharma.tokenVersion === 4, 'tokenVersion incremented on redemption');

  // 14. Reused token rejected + concurrent double-redemption race check
  const reusedRes = await redeemRoute.POST(
    makeReq({
      token: token2,
      newPassword: 'AnotherNewPassword!2026',
      confirmNewPassword: 'AnotherNewPassword!2026',
    })
  );
  check(reusedRes.status === 400, 'Reused reset token rejected (400)');

  // Issue token3 and race two concurrent redemption calls
  const issue3Res = await issueRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: batchAdminSharma.id } }
  );
  const issue3Body = await issue3Res.json();
  check(issue3Res.status === 200, 'Third reset token issued for concurrency check');
  const racePass = 'SharmaConcurrentNew#2026';
  const [raceA, raceB] = await Promise.all([
    redeemRoute.POST(
      makeReq({ token: issue3Body.resetToken, newPassword: racePass, confirmNewPassword: racePass })
    ),
    redeemRoute.POST(
      makeReq({ token: issue3Body.resetToken, newPassword: racePass, confirmNewPassword: racePass })
    ),
  ]);
  const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
  check(raceStatuses[0] === 200 && raceStatuses[1] === 400, 'Concurrent redemption allows only one 200 and rejects second (400)');

  // 15. Mandatory normal login + 2FA after redemption
  const newLoginRes = await loginRoute.POST(
    makeReq({ email: batchAdminSharma.email, password: racePass })
  );
  const newLoginBody = await newLoginRes.json();
  check(newLoginRes.status === 200 && newLoginBody.requiresTwoFactorSetup === true, 'New password login requires 2FA setup');
  check(newLoginRes.cookies.get('mkan2_session') === undefined, 'Password login alone does not skip 2FA');

  // Extract secret from setup response only in test to simulate authenticator scan
  const otpAfterReset = authenticator.generate(newLoginBody.secret);
  const verifyRes = await verify2faRoute.POST(
    makeReq({ token: newLoginBody.setupToken, code: otpAfterReset })
  );
  check(verifyRes.status === 200, 'Mandatory 2FA verification succeeds after password reset');
  const sharmaPostResetCookie = verifyRes.cookies.get('mkan2_session')?.value;
  check(Boolean(sharmaPostResetCookie), 'Session cookie issued only after normal login + 2FA');

  // Post-reset session works for assigned batch and rejects old pre-reset cookie
  const postBatchOk = await requireBatchAccess(
    makeReq({}, sharmaPostResetCookie),
    'bd4bd73b-2b1b-4590-be45-3e362f6511e5'
  );
  check(!(postBatchOk instanceof MockNextResponse), 'Post-reset session retains assigned batch authorization');
  const oldCookieStillRejected = await requireAuth(makeReq({}, sharmaPreResetCookie), ['BATCH_ADMIN']);
  check(oldCookieStillRejected instanceof MockNextResponse && oldCookieStillRejected.status === 401, 'Old pre-reset session remains permanently rejected');

  // Self-service password change also increments tokenVersion and invalidates old session
  const anotherNewPass = 'SharmaSecondRotation#2026';
  const changeRes = await changePwdRoute.POST(
    makeReq(
      {
        currentPassword: racePass,
        newPassword: anotherNewPass,
        confirmNewPassword: anotherNewPass,
      },
      sharmaPostResetCookie
    )
  );
  check(changeRes.status === 200, 'Self-service password change succeeds');
  const oldAfterChange = await requireAuth(makeReq({}, sharmaPostResetCookie), ['BATCH_ADMIN']);
  check(oldAfterChange instanceof MockNextResponse && oldAfterChange.status === 401, 'Self-service password change invalidates prior session');
  const refreshedAfterChange = changeRes.cookies.get('mkan2_session')?.value;
  const newAfterChangeOk = await requireAuth(makeReq({}, refreshedAfterChange), ['BATCH_ADMIN']);
  check(!(newAfterChangeOk instanceof MockNextResponse), 'Caller receives refreshed session with new tokenVersion');

  // 2FA reset by Super Admin (with mandatory step-up TOTP) also invalidates target's active sessions
  const reset2faRes = await resetAuthRoute.POST(
    makeReq({ totpCode: authenticator.generate(superTotpSecret) }, superCookie),
    { params: { id: batchAdminSharma.id } }
  );
  check(reset2faRes.status === 200, 'Super Admin 2FA reset succeeds');
  const after2faResetCheck = await requireAuth(makeReq({}, refreshedAfterChange), ['BATCH_ADMIN']);
  check(after2faResetCheck instanceof MockNextResponse && after2faResetCheck.status === 401, 'Super Admin 2FA reset invalidates target active session');

  // 16. Audit-event verification & zero secret/token leakage
  const issuedAudits = mockAuditEvents.filter(
    (e) => e.action === 'ADMIN_PASSWORD_RESET_ISSUED_BY_SUPER_ADMIN' && e.entityId === batchAdminSharma.id
  );
  const completedAudits = mockAuditEvents.filter(
    (e) => e.action === 'ADMIN_PASSWORD_RESET_COMPLETED' && e.entityId === batchAdminSharma.id
  );
  check(issuedAudits.length === 3, 'ADMIN_PASSWORD_RESET_ISSUED_BY_SUPER_ADMIN audit events recorded');
  check(completedAudits.length === 2, 'ADMIN_PASSWORD_RESET_COMPLETED audit events recorded');
  const auditJson = JSON.stringify(mockAuditEvents);
  check(
    !auditJson.includes(token1) &&
      !auditJson.includes(token2) &&
      !auditJson.includes(hashPasswordResetToken(token2)) &&
      !auditJson.includes(newSharmaPassword) &&
      !auditJson.includes(superTotpSecret),
    'Audit events never leak plaintext tokens, token hashes, passwords, or TOTP secrets'
  );

  // 17. Production DB guard checks
  const devGuard = validateDatabaseScriptSafety({
    mode: 'readonly',
    scriptName: 'test-phase-d2',
    argv: [],
    env: {
      NODE_ENV: 'development',
      DATABASE_URL:
        'postgresql://user:pass@ep-orange-mud-bit0c0l2-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
      DIRECT_URL:
        'postgresql://user:pass@ep-orange-mud-bit0c0l2.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    },
  });
  check(devGuard.targetKind === 'neon-dev', 'DB guard classifies Neon DEV endpoint cleanly');

  let blockedProdNodeEnv = false;
  try {
    validateDatabaseScriptSafety({
      mode: 'mutate',
      scriptName: 'test-phase-d2',
      argv: ['--confirm-destructive-dev'],
      env: {
        NODE_ENV: 'production',
        DATABASE_URL:
          'postgresql://user:pass@ep-orange-mud-bit0c0l2-pooler.c-5.ap-southeast-1.aws.neon.tech/neondb',
      },
    });
  } catch (e) {
    blockedProdNodeEnv = e instanceof DbSafetyGuardError && e.code === 'NODE_ENV_PRODUCTION_BLOCKED';
  }
  check(blockedProdNodeEnv, 'DB guard blocks NODE_ENV=production');

  let blockedProdEndpoint = false;
  try {
    validateDatabaseScriptSafety({
      mode: 'readonly',
      scriptName: 'test-phase-d2',
      argv: [],
      env: {
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://user:pass@ep-live-prod-1234.aws.neon.tech/neondb',
      },
    });
  } catch (e) {
    blockedProdEndpoint = e instanceof DbSafetyGuardError;
  }
  check(blockedProdEndpoint, 'DB guard blocks production/non-DEV endpoints');

  console.log(`\nALL PHASE D.2 ISOLATED TESTS PASSED: ${passed}/${passed}`);
}

runTests()
  .catch((err) => {
    console.error('PHASE D.2 TEST FAILURE:', err);
    process.exit(1);
  })
  .finally(() => {
    Module._load = originalLoad;
    fs.rmSync(compiledDir, { recursive: true, force: true });
  });
