/**
 * Isolated Regression Test Suite — Phase D.3D (Security Findings Remediation)
 *
 * Verifies:
 * 1. EMAIL_OTP fail-closed behavior when unconfigured, delivery failure cleanup,
 *    verified delivery success, recovery-code fallback, AUTHENTICATOR_APP preservation,
 *    and login UI non-misleading error handling.
 * 2. Audit logger privacy remediation: console warnings log adminId/role instead of email,
 *    password/auth reset audit events omit targetEmail while preserving non-sensitive evidence.
 * 3. Trusted Client IP extraction (resolveClientIp(req).auditIp) across all 10 remaining routes
 *    and repo-wide scan confirming zero raw X-Forwarded-For / targetEmail regressions.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const bcrypt = require('bcryptjs');
const { authenticator } = require('otplib');

const repoRoot = path.resolve(__dirname, '..');

process.env.NEXTAUTH_SECRET = 'isolated_phase_d3d_jwt_secret_minimum_32_bytes_99';
process.env.ADMIN_2FA_ENCRYPTION_KEY =
  'C1D2E3F4A5B60718293A4B5C6D7E8F90C1D2E3F4A5B60718293A4B5C6D7E8F90';
process.env.NODE_ENV = 'test';
delete process.env.RESEND_API_KEY;
delete process.env.EMAIL_FROM;
delete process.env.TRUSTED_PROXY_MODE;
delete process.env.TRUSTED_PROXY_HOPS;

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d3d-tests-'));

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
  clientIp: transpileFile('src/lib/auth/clientIp.ts', 'clientIp.js'),
  rateLimit: transpileFile('src/lib/auth/rateLimit.ts', 'rateLimit.js'),
  adminPasswordReset: transpileFile('src/lib/auth/adminPasswordReset.ts', 'adminPasswordReset.js'),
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
  resetAuth: transpileFile(
    'src/app/api/admin/super/admins/[id]/reset-auth/route.ts',
    'resetAuth.js'
  ),
  // 10 migrated routes
  certIssue: transpileFile('src/app/api/admin/super/certificates/issue/route.ts', 'certIssue.js'),
  exportsRoute: transpileFile('src/app/api/admin/super/exports/route.ts', 'exportsRoute.js'),
  recyclePurge: transpileFile('src/app/api/admin/super/recycle-bin/purge/route.ts', 'recyclePurge.js'),
  recycleRestore: transpileFile('src/app/api/admin/super/recycle-bin/restore/route.ts', 'recycleRestore.js'),
  recycleSoftDelete: transpileFile('src/app/api/admin/super/recycle-bin/soft-delete/route.ts', 'recycleSoftDelete.js'),
  upiSettings: transpileFile('src/app/api/admin/super/upi-settings/route.ts', 'upiSettings.js'),
  sessionLease: transpileFile('src/app/api/lms/session-lease/route.ts', 'sessionLease.js'),
  studentProfile: transpileFile('src/app/api/student/profile/route.ts', 'studentProfile.js'),
  batchContent: transpileFile('src/app/api/admin/batch/[id]/content/route.ts', 'batchContent.js'),
  ticketStatus: transpileFile('src/app/api/admin/tickets/[id]/status/route.ts', 'ticketStatus.js'),
};

class MockNextResponse {
  constructor(body, init = {}) {
    this._body = body;
    this.status = init.status || 200;
    const hMap = new Map();
    for (const [k, v] of Object.entries(init.headers || {})) {
      hMap.set(k.toLowerCase(), String(v));
    }
    this.headers = {
      get: (k) => hMap.get(String(k).toLowerCase()) || null,
      set: (k, v) => hMap.set(String(k).toLowerCase(), String(v)),
    };
    this.cookies = {
      _map: new Map(),
      set: (name, value, opts = {}) => {
        this.cookies._map.set(name, { value, opts });
      },
      get: (name) => this.cookies._map.get(name),
    };
  }
  async json() {
    return typeof this._body === 'string' ? JSON.parse(this._body) : this._body;
  }
  async text() {
    return typeof this._body === 'string' ? this._body : JSON.stringify(this._body);
  }
  static json(data, init = {}) {
    return new MockNextResponse(data, init);
  }
}

function makeReq({
  url = 'http://localhost:3000/api/test',
  method = 'POST',
  body = {},
  headers = {},
  ip,
  cookies = {},
} = {}) {
  const headerMap = new Map();
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== null) headerMap.set(k.toLowerCase(), String(v));
  }
  const bodyStr = JSON.stringify(body);
  return {
    url,
    nextUrl: new URL(url),
    method,
    ip,
    headers: {
      get: (name) => headerMap.get(String(name).toLowerCase()) || null,
    },
    cookies: {
      get: (name) => (cookies[name] ? { value: cookies[name] } : undefined),
    },
    text: async () => bodyStr,
    json: async () => body,
  };
}

// Using built-in rateLimitMod.createTestDistributedStore() for accurate Redis store simulation.

// State captured across route calls
const mockUsers = new Map();
const mockProfiles = new Map();
const mockResetTokens = new Map();
const mockAuditEvents = [];
const capturedServiceIps = [];
const capturedSessionLeaseCalls = [];
const capturedPolicyAcceptances = [];
let activeAuthUser = null;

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

function createMockPrisma() {
  const client = {
    user: {
      findUnique: async ({ where, select, include }) => {
        let u = null;
        if (where.id) u = mockUsers.get(where.id) || null;
        else if (where.email) {
          for (const candidate of mockUsers.values()) {
            if (candidate.email === where.email) {
              u = candidate;
              break;
            }
          }
        }
        if (!u) return null;
        const prof = mockProfiles.get(u.id) || null;
        if (include) {
          return {
            ...u,
            recoveryCodes: [...(u.recoveryCodes || [])],
            adminProfile: include.adminProfile ? (prof ? { ...prof } : null) : undefined,
          };
        }
        if (!select) return { ...u, adminProfile: prof ? { ...prof } : null };
        const out = {};
        for (const [k, v] of Object.entries(select)) {
          if (!v) continue;
          if (k === 'adminProfile') {
            out.adminProfile = prof ? { ...prof } : null;
          } else {
            out[k] = Array.isArray(u[k]) ? [...u[k]] : u[k];
          }
        }
        return out;
      },
      findMany: async () => [],
      update: async ({ where, data, select }) => {
        const u = mockUsers.get(where.id);
        if (!u) throw new Error('User not found');
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && v.increment !== undefined) {
            u[k] = (u[k] || 0) + v.increment;
          } else if (v !== undefined) {
            u[k] = Array.isArray(v) ? [...v] : v;
          }
        }
        if (!select) return { ...u };
        const out = {};
        for (const [k, v] of Object.entries(select)) {
          if (v) out[k] = Array.isArray(u[k]) ? [...u[k]] : u[k];
        }
        return out;
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const u of mockUsers.values()) {
          if (matchesWhere(u, where)) {
            for (const [k, v] of Object.entries(data)) {
              if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && v.increment !== undefined) {
                u[k] = (u[k] || 0) + v.increment;
              } else if (v !== undefined) {
                u[k] = Array.isArray(v) ? [...v] : v;
              }
            }
            count += 1;
          }
        }
        return { count };
      },
      count: async () => 2,
    },
    adminProfile: {
      update: async ({ where, data }) => {
        for (const p of mockProfiles.values()) {
          if (p.id === where.id || p.userId === where.userId) {
            Object.assign(p, data);
            return { ...p };
          }
        }
        throw new Error('AdminProfile not found');
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const p of mockProfiles.values()) {
          if (matchesWhere(p, where)) {
            Object.assign(p, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    auditEvent: {
      create: async ({ data }) => {
        const row = { id: `audit_${mockAuditEvents.length + 1}`, createdAt: new Date(), ...data };
        mockAuditEvents.push(row);
        return row;
      },
      findMany: async () => [],
    },
    adminPasswordResetToken: {
      findUnique: async ({ where, select }) => {
        let rec = null;
        if (where.tokenHash) {
          for (const tok of mockResetTokens.values()) {
            if (tok.tokenHash === where.tokenHash) {
              rec = tok;
              break;
            }
          }
        }
        if (!rec) return null;
        const u = mockUsers.get(rec.userId) || null;
        const prof = u ? mockProfiles.get(u.id) || null : null;
        const userWithProfile = u ? { ...u, adminProfile: prof ? { ...prof } : null } : null;
        if (!select) return { ...rec, user: userWithProfile };
        const out = {};
        for (const [k, v] of Object.entries(select)) {
          if (!v) continue;
          if (k === 'user') {
            out.user = userWithProfile;
          } else {
            out[k] = rec[k];
          }
        }
        return out;
      },
      create: async ({ data }) => {
        const row = { id: `tok_${mockResetTokens.size + 1}`, usedAt: null, invalidatedAt: null, ...data, createdAt: new Date() };
        mockResetTokens.set(row.id, row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const tok of mockResetTokens.values()) {
          if (!matchesWhere(tok, where)) continue;
          Object.assign(tok, data);
          count += 1;
        }
        return { count };
      },
    },
    paymentSetting: {
      findUnique: async () => ({ id: 'default', isManualUpiEnabled: false, upiId: 'old@okicici', displayName: 'Old' }),
      upsert: async ({ create }) => ({ ...create }),
    },
    studentProfile: {
      upsert: async ({ create }) => ({ id: 'prof_1', ...create }),
    },
    policyAcceptance: {
      create: async ({ data }) => {
        capturedPolicyAcceptances.push(data);
        return { id: 'pa_1', ...data };
      },
    },
    batchAnnouncement: {
      create: async ({ data }) => ({ id: 'ann_1', ...data }),
    },
    ticket: {
      findUnique: async ({ where }) => ({
        id: where.id,
        ticketNumber: 'TKT-101',
        status: 'OPEN',
        subject: 'Help',
        studentId: 'student-1',
        batchId: null,
      }),
      update: async ({ where, data }) => ({ id: where.id, ...data }),
    },
    notification: {
      create: async ({ data }) => ({ id: 'notif_1', ...data }),
    },
    $transaction: async (fn) => fn(client),
  };
  return client;
}

const mockPrisma = createMockPrisma();
const originalLoad = Module._load;

Module._load = function (request, parent, isMain) {
  if (request === 'next/server') return { NextResponse: MockNextResponse, NextRequest: class {} };
  if (request === 'next/headers') return { cookies: () => ({ get: () => undefined }) };
  if (request === '@prisma/client') return { Prisma: { JsonNull: null } };
  if (request === '@/lib/prisma') return mockPrisma;
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/auth/clientIp') return require(compiled.clientIp);
  if (request === '@/lib/auth/rateLimit') return require(compiled.rateLimit);
  if (request === '@/lib/auth/adminPasswordReset') return require(compiled.adminPasswordReset);
  if (request === '@/lib/auth/stepUpTotp') return require(compiled.stepUpTotp);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/twoFactor') return require(compiled.twoFactor);
  if (request === '@/lib/audit/auditLogger') return require(compiled.auditLogger);
  if (request === '@/lib/auth/rbac') {
    return {
      requireAuth: async () => ({ user: activeAuthUser }),
      requireBatchAccess: async () => ({ user: activeAuthUser }),
      checkBatchScope: async () => true,
    };
  }
  if (request === '@/lib/services/certificateService') {
    return {
      issueCertificate: async (input) => {
        capturedServiceIps.push({ route: 'certificates/issue', ipAddress: input.ipAddress });
        return { certificateNumber: 'CERT-1' };
      },
    };
  }
  if (request === '@/lib/services/recycleBinService') {
    return {
      purgeRecycleBinItem: async (_id, _adminId, ipAddress) => {
        capturedServiceIps.push({ route: 'recycle-bin/purge', ipAddress });
      },
      restoreEntity: async (_id, _adminId, ipAddress) => {
        capturedServiceIps.push({ route: 'recycle-bin/restore', ipAddress });
        return { restored: true };
      },
      softDeleteEntity: async ({ ipAddress }) => {
        capturedServiceIps.push({ route: 'recycle-bin/soft-delete', ipAddress });
        return { id: 'rb_1' };
      },
    };
  }
  if (request === '@/lib/lms/sessionLease') {
    return {
      acquireSessionLease: async (arg0, _fp, ipArg) => {
        const ipAddress = typeof arg0 === 'object' && arg0 !== null ? arg0.ipAddress : ipArg;
        capturedSessionLeaseCalls.push({ action: 'acquire', ipAddress });
        return { granted: true };
      },
      heartbeatSessionLease: async () => ({ ok: true }),
      releaseSessionLease: async () => ({ ok: true }),
    };
  }
  if (!request.startsWith('.') && !path.isAbsolute(request) && request.startsWith('@/')) {
    const subPath = request.slice(2);
    const candidates = [
      path.join(repoRoot, 'src', `${subPath}.ts`),
      path.join(repoRoot, 'src', subPath, 'index.ts'),
      path.join(repoRoot, 'src', `${subPath}.js`),
    ];
    for (const cand of candidates) {
      if (fs.existsSync(cand)) {
        const cacheName = `${subPath.replace(/[^a-zA-Z0-9_-]/g, '_')}.js`;
        const outPath = path.join(compiledDir, cacheName);
        if (!fs.existsSync(outPath)) {
          const src = fs.readFileSync(cand, 'utf8');
          const transpiled = ts.transpileModule(src, {
            compilerOptions: {
              module: ts.ModuleKind.CommonJS,
              target: ts.ScriptTarget.ES2020,
              esModuleInterop: true,
            },
          });
          fs.writeFileSync(outPath, transpiled.outputText, 'utf8');
        }
        return originalLoad.call(this, outPath, parent, isMain);
      }
    }
  }
  if (!request.startsWith('.') && !path.isAbsolute(request) && !request.startsWith('@/')) {
    try {
      const resolved = require.resolve(request, { paths: [repoRoot] });
      return originalLoad.call(this, resolved, parent, isMain);
    } catch {
      // fall through to default loader
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};

async function runTests() {
  const rateLimitMod = require(compiled.rateLimit);
  const twoFactorMod = require(compiled.twoFactor);
  const auditLoggerMod = require(compiled.auditLogger);
  const clientIpMod = require(compiled.clientIp);

  const sharedStore = rateLimitMod.createTestDistributedStore();
  rateLimitMod.setSecurityStoreForTests(sharedStore);

  const loginRoute = require(compiled.adminLogin);
  const verify2faRoute = require(compiled.admin2faVerify);
  const resetPasswordIssueRoute = require(compiled.resetPasswordIssue);
  const resetPasswordRedeemRoute = require(compiled.resetPasswordRedeem);
  const resetAuthRoute = require(compiled.resetAuth);

  const certIssueRoute = require(compiled.certIssue);
  const exportsRoute = require(compiled.exportsRoute);
  const recyclePurgeRoute = require(compiled.recyclePurge);
  const recycleRestoreRoute = require(compiled.recycleRestore);
  const recycleSoftDeleteRoute = require(compiled.recycleSoftDelete);
  const upiSettingsRoute = require(compiled.upiSettings);
  const sessionLeaseRoute = require(compiled.sessionLease);
  const studentProfileRoute = require(compiled.studentProfile);
  const batchContentRoute = require(compiled.batchContent);
  const ticketStatusRoute = require(compiled.ticketStatus);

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

  let passed = 0;
  function check(cond, desc) {
    assert.ok(cond, `FAILED: ${desc}`);
    passed += 1;
    origLog(`  [PASS] ${desc}`);
  }

  try {
    const superSecret = authenticator.generateSecret();
    const sharmaSecret = authenticator.generateSecret();
    const superPass = 'SuperD3dPass!2026';
    const sharmaPass = 'SharmaD3dPass!2026';
    const vermaPass = 'VermaD3dPass!2026';
    const backupPlain = 'RECV-9988';
    const backupHash = await bcrypt.hash(backupPlain, 10);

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
      name: 'Prof. Sharma',
      role: 'BATCH_ADMIN',
      isActive: true,
      deletedAt: null,
      twoFactorEnabled: true,
      twoFactorMethod: 'AUTHENTICATOR_APP',
      twoFactorSecret: twoFactorMod.encryptTotpSecret(sharmaSecret),
      recoveryCodes: [],
      tokenVersion: 1,
      mustChangePassword: false,
    };
    const batchVerma = {
      id: 'ad877832-a224-4ef6-88f2-b1df39df39e2',
      email: 'teacher.verma@mkai2techacademy.com',
      name: 'Prof. Verma',
      role: 'BATCH_ADMIN',
      isActive: true,
      deletedAt: null,
      twoFactorEnabled: true,
      twoFactorMethod: 'EMAIL_OTP',
      twoFactorSecret: null,
      recoveryCodes: [backupHash],
      tokenVersion: 1,
      mustChangePassword: false,
    };
    mockUsers.set(superAdmin.id, superAdmin);
    mockUsers.set(batchSharma.id, batchSharma);
    mockUsers.set(batchVerma.id, batchVerma);
    mockProfiles.set(superAdmin.id, { id: 'prof-super', userId: superAdmin.id, phone: await bcrypt.hash(superPass, 10) });
    mockProfiles.set(batchSharma.id, { id: 'prof-sharma', userId: batchSharma.id, phone: await bcrypt.hash(sharmaPass, 10) });
    mockProfiles.set(batchVerma.id, { id: 'prof-verma', userId: batchVerma.id, phone: await bcrypt.hash(vermaPass, 10) });

    origLog('\n=== 1. EMAIL_OTP Remediation Tests ===');
    check(twoFactorMod.isEmailOtpDeliveryAvailable() === false, 'EMAIL_OTP delivery reports unavailable when unconfigured');

    let generateThrew = false;
    try {
      await twoFactorMod.generateEmailOtp(batchVerma.email);
    } catch (e) {
      generateThrew = e && e.code === 'EMAIL_OTP_UNAVAILABLE';
    }
    const otpKey = rateLimitMod.hashRateLimitIdentifier('email-otp', batchVerma.email);
    check(generateThrew && (await sharedStore.getKey(otpKey)) === null, 'generateEmailOtp refuses to create/store OTP when unconfigured');

    const unconfRes = await loginRoute.POST(
      makeReq({ body: { email: batchVerma.email, password: vermaPass }, ip: '127.0.0.10' })
    );
    const unconfBody = await unconfRes.json();
    if (unconfRes.status !== 503) origLog('DEBUG unconfRes:', unconfRes.status, unconfBody);
    check(
      unconfRes.status === 503 &&
        unconfBody.emailOtpUnavailable === true &&
        unconfBody.code === 'EMAIL_OTP_UNAVAILABLE' &&
        !unconfBody.challengeToken &&
        !unconfBody.requiresTwoFactorVerification &&
        (await sharedStore.getKey(otpKey)) === null,
      'Login with EMAIL_OTP fails closed (503, emailOtpUnavailable, zero challengeToken, zero Redis writes) when transport missing'
    );

    // Mint a real EMAIL_OTP challenge while transport is briefly available, then disable transport
    // to verify non-recovery EMAIL_OTP fails closed 503 while backup recovery codes remain usable.
    twoFactorMod.setEmailOtpTransportForTests({
      isConfigured: () => true,
      sendEmailOtp: async () => ({ delivered: true }),
    });
    const issuedChallengeRes = await loginRoute.POST(
      makeReq({ body: { email: batchVerma.email, password: vermaPass }, ip: '127.0.0.10' })
    );
    const issuedChallengeBody = await issuedChallengeRes.json();
    const dummyChallengeToken = issuedChallengeBody.challengeToken;
    twoFactorMod.setEmailOtpTransportForTests(null);
    const unconfVerifyRes = await verify2faRoute.POST(
      makeReq({ body: { token: dummyChallengeToken, code: '123456', isRecoveryCode: false }, ip: '127.0.0.11' })
    );
    const unconfVerifyBody = await unconfVerifyRes.json();
    check(
      unconfVerifyRes.status === 503 && unconfVerifyBody.code === 'EMAIL_OTP_UNAVAILABLE',
      '2FA verify rejects EMAIL_OTP with 503 when email transport is unavailable'
    );

    const recoveryVerifyRes = await verify2faRoute.POST(
      makeReq({ body: { token: dummyChallengeToken, code: backupPlain, isRecoveryCode: true }, ip: '127.0.0.12' })
    );
    check(recoveryVerifyRes.status === 200, 'Backup recovery code remains usable even when EMAIL_OTP transport is unavailable');

    // AUTHENTICATOR_APP remains unaffected without email transport
    const totpLoginRes = await loginRoute.POST(
      makeReq({ body: { email: batchSharma.email, password: sharmaPass }, ip: '127.0.0.13' })
    );
    const totpLoginBody = await totpLoginRes.json();
    check(
      totpLoginRes.status === 200 &&
        totpLoginBody.requiresTwoFactorVerification === true &&
        Boolean(totpLoginBody.challengeToken) &&
        totpLoginBody.method === 'AUTHENTICATOR_APP',
      'AUTHENTICATOR_APP login succeeds while EMAIL_OTP is unavailable (no silent downgrade/switch)'
    );

    // Delivery failure cleans up Redis OTP and fails closed with 503
    sharedStore.clearAll();
    twoFactorMod.setEmailOtpTransportForTests({
      isConfigured: () => true,
      sendEmailOtp: async () => ({ delivered: false, reason: 'SMTP_TIMEOUT' }),
    });
    const failDeliverRes = await loginRoute.POST(
      makeReq({ body: { email: batchVerma.email, password: vermaPass }, ip: '127.0.0.14' })
    );
    const failDeliverBody = await failDeliverRes.json();
    check(
      failDeliverRes.status === 503 &&
        failDeliverBody.emailOtpUnavailable === true &&
        failDeliverBody.code === 'EMAIL_OTP_DELIVERY_FAILED' &&
        !failDeliverBody.challengeToken &&
        (await sharedStore.getKey(otpKey)) === null,
      'Failed OTP email delivery clears Redis OTP and fails closed (503, EMAIL_OTP_DELIVERY_FAILED)'
    );

    // Verified delivery success returns challengeToken and verifies end-to-end without leaking OTP
    let deliveredOtp = null;
    twoFactorMod.setEmailOtpTransportForTests({
      isConfigured: () => true,
      sendEmailOtp: async (_toEmail, otp) => {
        deliveredOtp = otp;
        return { delivered: true };
      },
    });
    const logCountBeforeOk = capturedLogs.length;
    const okDeliverRes = await loginRoute.POST(
      makeReq({ body: { email: batchVerma.email, password: vermaPass }, ip: '127.0.0.15' })
    );
    const okDeliverBody = await okDeliverRes.json();
    const okDeliverLogs = capturedLogs.slice(logCountBeforeOk).join('\n');
    check(
      okDeliverRes.status === 200 &&
        okDeliverBody.requiresTwoFactorVerification === true &&
        okDeliverBody.method === 'EMAIL_OTP' &&
        Boolean(okDeliverBody.challengeToken) &&
        /^\d{6}$/.test(deliveredOtp) &&
        !okDeliverLogs.includes(deliveredOtp) &&
        !JSON.stringify(okDeliverBody).includes(deliveredOtp),
      'Verified EMAIL_OTP delivery issues challenge and never exposes OTP in logs or response'
    );
    const okVerifyRes = await verify2faRoute.POST(
      makeReq({ body: { token: okDeliverBody.challengeToken, code: deliveredOtp }, ip: '127.0.0.16' })
    );
    check(okVerifyRes.status === 200, 'Delivered EMAIL_OTP completes 2FA verification cleanly');
    twoFactorMod.setEmailOtpTransportForTests(null);

    // Admin login UI source check
    const loginPageSrc = fs.readFileSync(path.join(repoRoot, 'src/app/admin/login/page.tsx'), 'utf8');
    check(
      loginPageSrc.includes('data.emailOtpUnavailable || !res.ok') &&
        loginPageSrc.includes("typeof data.challengeToken === 'string'") &&
        loginPageSrc.includes('data.challengeToken.length > 0') &&
        loginPageSrc.includes("{step === '2FA_CHALLENGE' && Boolean(tempToken) && (") &&
        !loginPageSrc.includes('has been sent to your admin email'),
      'admin/login/page.tsx guards against !res.ok / missing challengeToken / tempToken and never claims code was sent when unavailable'
    );

    origLog('\n=== 2. Audit Logger & Email PII Privacy Tests ===');
    const logStart = capturedLogs.length;
    await auditLoggerMod.logAuditEvent({
      adminId: superAdmin.id,
      action: 'USER_ROLE_CHANGED',
      entityType: 'User',
      entityId: batchSharma.id,
      ipAddress: '127.0.0.1',
    });

    activeAuthUser = superAdmin;
    const stepUp1 = authenticator.generate(superSecret);
    await resetPasswordIssueRoute.POST(
      makeReq({ body: { totpCode: stepUp1, mode: 'link' }, ip: '127.0.0.1' }),
      { params: { id: batchSharma.id } }
    );
    const issuedPlainToken = mockAuditEvents.length > 0 ? null : null;
    // Also redeem a reset token to verify ADMIN_PASSWORD_RESET_COMPLETED
    const stepUp2 = authenticator.generate(superSecret);
    const issueRes2 = await resetPasswordIssueRoute.POST(
      makeReq({ body: { totpCode: stepUp2, mode: 'link' }, ip: '127.0.0.1' }),
      { params: { id: batchSharma.id } }
    );
    const issueBody2 = await issueRes2.json();
    const tokenParam = issueBody2.resetToken;
    const redeemRes = await resetPasswordRedeemRoute.POST(
      makeReq({
        body: { token: tokenParam, newPassword: 'NewValidPass!2026', confirmNewPassword: 'NewValidPass!2026' },
        ip: '127.0.0.1',
      })
    );
    const redeemBody = await redeemRes.json();
    if (redeemRes.status !== 200) origLog('DEBUG redeemRes:', redeemRes.status, redeemBody);
    assert.strictEqual(redeemRes.status, 200);
    const stepUp3 = authenticator.generate(superSecret);
    await resetAuthRoute.POST(
      makeReq({ body: { totpCode: stepUp3 }, ip: '127.0.0.1' }),
      { params: { id: batchSharma.id } }
    );

    const warnLogs = capturedLogs.slice(logStart).join('\n');
    const serializedAudits = JSON.stringify(mockAuditEvents);
    check(
      warnLogs.includes(`adminId=${superAdmin.id}`) &&
        warnLogs.includes(`role=${superAdmin.role}`) &&
        !warnLogs.includes(superAdmin.email) &&
        !warnLogs.includes(batchSharma.email) &&
        !warnLogs.includes('@'),
      'High-risk [AUDIT-ALERT] console.warn logs adminId and role instead of raw email'
    );
    check(
      !serializedAudits.includes('targetEmail') &&
        !serializedAudits.includes(superAdmin.email) &&
        !serializedAudits.includes(batchSharma.email) &&
        !serializedAudits.includes(batchVerma.email),
      'Audit events omit targetEmail and contain zero raw admin email addresses'
    );
    const issuedEvt = mockAuditEvents.find((e) => e.action === 'ADMIN_PASSWORD_RESET_ISSUED_BY_SUPER_ADMIN');
    const completedEvt = mockAuditEvents.find((e) => e.action === 'ADMIN_PASSWORD_RESET_COMPLETED');
    const authResetEvt = mockAuditEvents.find((e) => e.action === 'ADMIN_AUTH_RESET_BY_SUPER_ADMIN');
    check(
      Boolean(issuedEvt?.newValues?.targetAdminId === batchSharma.id) &&
        Boolean(completedEvt?.newValues?.targetAdminId === batchSharma.id) &&
        Boolean(authResetEvt?.newValues?.targetAdminId === batchSharma.id),
      'Password & auth reset audit events retain targetAdminId & non-sensitive metadata'
    );

    origLog('\n=== 3. Trusted Client IP Migration Tests (All 10 Remaining Routes) ===');
    const spoofHeader = { 'x-forwarded-for': '203.0.113.199', 'user-agent': 'SpoofTestAgent' };
    activeAuthUser = { id: superAdmin.id, role: 'SUPER_ADMIN', email: superAdmin.email, name: 'Super Admin' };

    const auditStart = mockAuditEvents.length;
    const r1 = await certIssueRoute.POST(
      makeReq({ body: { studentId: 's1', entityType: 'COURSE', entityId: 'c1' }, headers: spoofHeader })
    );
    const r2 = await exportsRoute.GET(
      makeReq({ url: 'http://localhost:3000/api/admin/super/exports?type=students&format=csv', method: 'GET', headers: spoofHeader })
    );
    const r3 = await recyclePurgeRoute.DELETE(
      makeReq({
        url: 'http://localhost:3000/api/admin/super/recycle-bin/purge?id=rb_1',
        method: 'DELETE',
        headers: spoofHeader,
      })
    );
    const r4 = await recycleRestoreRoute.POST(makeReq({ body: { recycleBinId: 'rb_1' }, headers: spoofHeader }));
    const r5 = await recycleSoftDeleteRoute.POST(
      makeReq({ body: { entityType: 'Course', entityId: 'c1' }, headers: spoofHeader })
    );
    const r6 = await upiSettingsRoute.PUT(
      makeReq({ body: { isManualUpiEnabled: false, upiId: 'academy@okicici', displayName: 'MKAI2' }, headers: spoofHeader })
    );
    const r7 = await sessionLeaseRoute.POST(
      makeReq({ body: { action: 'ACQUIRE', deviceFingerprint: 'fp_test_1', deviceId: 'dev1', leaseId: 'lease1' }, headers: spoofHeader, ip: '198.51.100.77' })
    );
    const r8 = await studentProfileRoute.PATCH(
      makeReq({ method: 'PATCH', body: { city: 'Delhi', policyAccepted: true, policyVersion: 'v1' }, headers: spoofHeader, ip: '198.51.100.88' })
    );
    const r9 = await batchContentRoute.POST(
      makeReq({ body: { title: 'Notice', content: 'Updated' }, headers: spoofHeader }),
      { params: { id: 'batch-1' } }
    );
    const r10 = await ticketStatusRoute.PUT(
      makeReq({ body: { status: 'IN_PROGRESS' }, headers: spoofHeader }),
      { params: { id: 'tkt-1' } }
    );
    if ([r1, r2, r3, r4, r5, r6, r7, r8, r9, r10].some((r) => r.status !== 200)) {
      origLog('Non-200 bodies:', {
        r1: r1.status !== 200 ? await r1.json() : 200,
        r3: r3.status !== 200 ? await r3.json() : 200,
        r7: r7.status !== 200 ? await r7.json() : 200,
      });
    }

    const newRouteAudits = mockAuditEvents.slice(auditStart);
    const allRecordedIps = [
      ...capturedServiceIps.map((x) => `${x.route}:${x.ipAddress}`),
      ...newRouteAudits.map((e) => `${e.action}:${e.ipAddress}`),
      ...capturedSessionLeaseCalls.map((x) => `session-lease:${x.ipAddress}`),
      ...capturedPolicyAcceptances.map((x) => `student/profile:${x.ipAddress}`),
    ];
    check(
      [r1, r2, r3, r4, r5, r6, r7, r8, r9, r10].every((r) => r.status === 200) &&
        allRecordedIps.length === 10 &&
        !allRecordedIps.some((entry) => entry.includes('203.0.113.199')),
      'All 10 migrated routes return 200 and ignore spoofed X-Forwarded-For in direct mode'
    );
    const ipExpectationOk =
      capturedServiceIps.every((x) => x.ipAddress === '127.0.0.1') &&
      newRouteAudits.every((e) => e.ipAddress === '127.0.0.1') &&
      capturedSessionLeaseCalls[0]?.ipAddress === '198.51.100.77' &&
      capturedPolicyAcceptances[0]?.ipAddress === '198.51.100.88';
    if (!ipExpectationOk) {
      origLog('DEBUG recorded IPs:', { capturedServiceIps, newRouteAudits: newRouteAudits.map((e) => [e.action, e.ipAddress]), capturedSessionLeaseCalls, capturedPolicyAcceptances });
    }
    check(
      ipExpectationOk,
      'Migrated routes record resolveClientIp(req).auditIp (legit socket req.ip or 127.0.0.1 fallback)'
    );

    // Programmatic source scan across src/
    const srcFiles = [];
    function walk(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else srcFiles.push(full);
      }
    }
    walk(path.join(repoRoot, 'src'));
    const rawXffMatches = [];
    const targetEmailMatches = [];
    for (const file of srcFiles) {
      const rel = path.relative(repoRoot, file).replace(/\\/g, '/');
      const content = fs.readFileSync(file, 'utf8');
      if (rel !== 'src/lib/auth/clientIp.ts' && /x-forwarded-for/i.test(content)) {
        rawXffMatches.push(rel);
      }
      if (/targetEmail/.test(content)) {
        targetEmailMatches.push(rel);
      }
    }
    check(rawXffMatches.length === 0, `Zero raw x-forwarded-for reads outside src/lib/auth/clientIp.ts (found: ${rawXffMatches.length})`);
    check(targetEmailMatches.length === 0, `Zero targetEmail fields in src/ (found: ${targetEmailMatches.length})`);
    check(clientIpMod.resolveClientIp(makeReq({ headers: spoofHeader })).auditIp === '127.0.0.1', 'resolveClientIp auditIp fails safe to 127.0.0.1');

    origLog(`\nALL PHASE D.3D REMEDIATION TESTS PASSED: ${passed}/${passed}`);
  } finally {
    console.log = origLog;
    console.warn = origWarn;
    console.error = origErr;
    twoFactorMod.setEmailOtpTransportForTests(null);
    rateLimitMod.setSecurityStoreForTests(null);
    Module._load = originalLoad;
    fs.rmSync(compiledDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
