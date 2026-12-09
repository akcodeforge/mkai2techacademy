/**
 * Isolated RBAC & Data Isolation Security Test Suite — Phase D.5
 *
 * Exercises compiled production TypeScript RBAC helpers, EntitlementService,
 * LMS endpoints, Certificate download endpoint, and regression checks without
 * mutating Neon DEV or accessing Production.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');

process.env.NEXTAUTH_SECRET = 'isolated_phase_d5_jwt_secret_minimum_32_bytes_99';
process.env.ADMIN_2FA_ENCRYPTION_KEY =
  'D1E2F3A4B5C60718293A4B5C6D7E8F90D1E2F3A4B5C60718293A4B5C6D7E8F90';
process.env.NODE_ENV = 'test';

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d5-tests-'));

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
  entitlementService: transpileFile('src/lib/services/entitlementService.ts', 'entitlementService.js'),
  lmsBatch: transpileFile('src/app/api/lms/batch/[id]/route.ts', 'lmsBatch.js'),
  lmsCourse: transpileFile('src/app/api/lms/course/[id]/route.ts', 'lmsCourse.js'),
  lmsLecture: transpileFile('src/app/api/lms/lecture/[id]/route.ts', 'lmsLecture.js'),
  lmsMaterialView: transpileFile('src/app/api/lms/materials/[id]/view/route.ts', 'lmsMaterialView.js'),
  lmsProgress: transpileFile('src/app/api/lms/progress/route.ts', 'lmsProgress.js'),
  certDownload: transpileFile('src/app/api/student/certificates/[id]/download/route.ts', 'certDownload.js'),
  adminBatchContent: transpileFile('src/app/api/admin/batch/[id]/content/route.ts', 'adminBatchContent.js'),
  clientIp: transpileFile('src/lib/auth/clientIp.ts', 'clientIp.js'),
  auditLogger: transpileFile('src/lib/audit/auditLogger.ts', 'auditLogger.js'),
};

class MockNextResponse {
  constructor(body, init = {}) {
    this._body = body;
    this.status = init.status || 200;
    this.headers = new Map(Object.entries(init.headers || {}));
  }
  async json() {
    return this._body;
  }
  static json(data, init = {}) {
    return new MockNextResponse(data, init);
  }
}

function makeReq({ url = 'http://localhost:3000/api/test', method = 'GET', body = {}, headers = {}, sessionToken = null } = {}) {
  const lowerHeaders = new Map(Object.entries({ 'user-agent': 'PhaseD5Test/1.0', ...headers }).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    url,
    nextUrl: new URL(url),
    method,
    headers: {
      get: (k) => lowerHeaders.get(String(k).toLowerCase()) ?? null,
    },
    cookies: {
      get: (name) => (name === 'mkan2_session' && sessionToken ? { value: sessionToken } : undefined),
    },
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

// ---------- Curriculum & Security Fixtures ----------
const users = new Map([
  ['super-1', { id: 'super-1', email: 'admin@mkai2techacademy.com', name: 'Super Admin', role: 'SUPER_ADMIN', isActive: true, deletedAt: null, tokenVersion: 1, mustChangePassword: false }],
  ['teacher-a', { id: 'teacher-a', email: 'teacher.a@mkai2techacademy.com', name: 'Teacher A', role: 'BATCH_ADMIN', isActive: true, deletedAt: null, tokenVersion: 1, mustChangePassword: false }],
  ['teacher-b', { id: 'teacher-b', email: 'teacher.b@mkai2techacademy.com', name: 'Teacher B', role: 'BATCH_ADMIN', isActive: true, deletedAt: null, tokenVersion: 1, mustChangePassword: false }],
  ['teacher-c', { id: 'teacher-c', email: 'teacher.c@mkai2techacademy.com', name: 'Teacher C', role: 'BATCH_ADMIN', isActive: true, deletedAt: null, tokenVersion: 1, mustChangePassword: false }],
  ['student-1', { id: 'student-1', email: 'student1@example.com', name: 'Student 1', role: 'STUDENT', isActive: true, deletedAt: null, tokenVersion: 0, mustChangePassword: false }],
  ['student-2', { id: 'student-2', email: 'student2@example.com', name: 'Student 2', role: 'STUDENT', isActive: true, deletedAt: null, tokenVersion: 0, mustChangePassword: false }],
]);

// Batch assignments:
// teacher-a -> batch-1, batch-3 (multi-batch teacher)
// teacher-b -> batch-1, batch-2 (multi-teacher on batch-1, exclusive on batch-2)
// teacher-c -> none
const adminBatchAssignments = [
  { adminProfileUserId: 'teacher-a', batchId: 'batch-1' },
  { adminProfileUserId: 'teacher-a', batchId: 'batch-3' },
  { adminProfileUserId: 'teacher-b', batchId: 'batch-1' },
  { adminProfileUserId: 'teacher-b', batchId: 'batch-2' },
];

// Subject teacher assignments:
// subj-a1-only (batch-1, course-linked) -> teacher-a only
// subj-b1-only (batch-1) -> teacher-b only
// subj-b1-shared (batch-1) -> [] (no subject restriction; all batch-1 admins allowed)
// subj-b2 (batch-2) -> rogue teacher-c assignment (must NOT bypass batch-2 assignment!) + teacher-b
// subj-b3 (batch-3) -> []
// subj-cross-b2 (batch-2, course-linked) -> []
// subj-standalone (batchId: null, course-standalone) -> rogue teacher-c assignment (must NOT bypass missing batch!)
const subjectTeacherAssignments = [
  { subjectId: 'subj-a1-only', adminProfileUserId: 'teacher-a' },
  { subjectId: 'subj-b1-only', adminProfileUserId: 'teacher-b' },
  { subjectId: 'subj-b2', adminProfileUserId: 'teacher-b' },
  { subjectId: 'subj-b2', adminProfileUserId: 'teacher-c' },
  { subjectId: 'subj-standalone', adminProfileUserId: 'teacher-c' },
];

const courses = new Map([
  ['course-linked', { id: 'course-linked', title: 'Linked JEE Maths Course', category: { name: 'JEE' } }],
  ['course-standalone', { id: 'course-standalone', title: 'Standalone Paid Web Course', category: { name: 'Web' } }],
]);

const batches = new Map([
  ['batch-1', { id: 'batch-1', name: 'Batch 1 JEE', category: { name: 'JEE' }, announcements: [] }],
  ['batch-2', { id: 'batch-2', name: 'Batch 2 NEET', category: { name: 'NEET' }, announcements: [] }],
  ['batch-3', { id: 'batch-3', name: 'Batch 3 Foundation', category: { name: 'Foundation' }, announcements: [] }],
]);

const subjects = new Map([
  ['subj-a1-only', { id: 'subj-a1-only', title: 'Calculus A1', order: 1, batchId: 'batch-1', courseId: 'course-linked' }],
  ['subj-b1-only', { id: 'subj-b1-only', title: 'Mechanics B1', order: 2, batchId: 'batch-1', courseId: null }],
  ['subj-b1-shared', { id: 'subj-b1-shared', title: 'Shared Chemistry B1', order: 3, batchId: 'batch-1', courseId: null }],
  ['subj-b2', { id: 'subj-b2', title: 'Biology B2', order: 1, batchId: 'batch-2', courseId: null }],
  ['subj-b3', { id: 'subj-b3', title: 'Foundation B3', order: 1, batchId: 'batch-3', courseId: null }],
  ['subj-cross-b2', { id: 'subj-cross-b2', title: 'Cross Course Subj in B2', order: 2, batchId: 'batch-2', courseId: 'course-linked' }],
  ['subj-standalone', { id: 'subj-standalone', title: 'Standalone React', order: 1, batchId: null, courseId: 'course-standalone' }],
]);

const lectures = new Map([
  ['lec-a1-paid', { id: 'lec-a1-paid', title: 'Lec A1 Paid', subjectId: 'subj-a1-only', videoProvider: 'YOUTUBE', videoId: 'vid-a1-secret', durationSec: 600, isDemo: false, isFreeLearning: false, isPublished: true, order: 1 }],
  ['lec-b1-only-paid', { id: 'lec-b1-only-paid', title: 'Lec B1 Only Paid', subjectId: 'subj-b1-only', videoProvider: 'YOUTUBE', videoId: 'vid-b1-only-secret', durationSec: 600, isDemo: false, isFreeLearning: false, isPublished: true, order: 1 }],
  ['lec-b1-shared-paid', { id: 'lec-b1-shared-paid', title: 'Lec B1 Shared Paid', subjectId: 'subj-b1-shared', videoProvider: 'YOUTUBE', videoId: 'vid-b1-shared-secret', durationSec: 600, isDemo: false, isFreeLearning: false, isPublished: true, order: 1 }],
  ['lec-b2-paid', { id: 'lec-b2-paid', title: 'Lec B2 Paid', subjectId: 'subj-b2', videoProvider: 'YOUTUBE', videoId: 'vid-b2-secret', durationSec: 600, isDemo: false, isFreeLearning: false, isPublished: true, order: 1 }],
  ['lec-b3-paid', { id: 'lec-b3-paid', title: 'Lec B3 Paid', subjectId: 'subj-b3', videoProvider: 'YOUTUBE', videoId: 'vid-b3-secret', durationSec: 600, isDemo: false, isFreeLearning: false, isPublished: true, order: 1 }],
  ['lec-standalone-paid', { id: 'lec-standalone-paid', title: 'Lec Standalone Paid', subjectId: 'subj-standalone', videoProvider: 'YOUTUBE', videoId: 'vid-standalone-secret', durationSec: 600, isDemo: false, isFreeLearning: false, isPublished: true, order: 1 }],
  ['lec-demo-public', { id: 'lec-demo-public', title: 'Demo Public Lecture', subjectId: 'subj-standalone', videoProvider: 'YOUTUBE', videoId: 'vid-demo-public', durationSec: 300, isDemo: true, isFreeLearning: false, isPublished: true, order: 2 }],
]);

const materials = new Map([
  ['mat-a1-paid', { id: 'mat-a1-paid', title: 'Notes A1', lectureId: 'lec-a1-paid', fileKey: 'k/a1.pdf', fileSizeMb: 1.5 }],
  ['mat-b1-only-paid', { id: 'mat-b1-only-paid', title: 'Notes B1 Only', lectureId: 'lec-b1-only-paid', fileKey: 'k/b1-only.pdf', fileSizeMb: 1.5 }],
  ['mat-b2-paid', { id: 'mat-b2-paid', title: 'Notes B2', lectureId: 'lec-b2-paid', fileKey: 'k/b2.pdf', fileSizeMb: 1.5 }],
  ['mat-b3-paid', { id: 'mat-b3-paid', title: 'Notes B3', lectureId: 'lec-b3-paid', fileKey: 'k/b3.pdf', fileSizeMb: 1.5 }],
  ['mat-standalone-paid', { id: 'mat-standalone-paid', title: 'Notes Standalone', lectureId: 'lec-standalone-paid', fileKey: 'k/st.pdf', fileSizeMb: 1.5 }],
]);

const futureDate = new Date(Date.now() + 86400 * 1000 * 30);
const entitlements = [
  { id: 'ent-1', userId: 'student-1', productType: 'BATCH', batchId: 'batch-1', courseId: null, isActive: true, expiresAt: futureDate },
  { id: 'ent-2', userId: 'student-1', productType: 'COURSE', batchId: null, courseId: 'course-standalone', isActive: true, expiresAt: futureDate },
  { id: 'ent-3', userId: 'student-2', productType: 'BATCH', batchId: 'batch-2', courseId: null, isActive: true, expiresAt: futureDate },
];

const certificates = new Map([
  ['cert-1', { id: 'cert-1', certificateNumber: 'MKAN-CERT-2026-00001', userId: 'student-1', courseOrBatchTitle: 'Batch 1 JEE', completionDate: new Date(), pdfKey: 'MKAN-CERT-2026-00001.pdf', issuedAt: new Date() }],
  ['cert-2', { id: 'cert-2', certificateNumber: 'MKAN-CERT-2026-00002', userId: 'student-2', courseOrBatchTitle: 'Batch 2 NEET', completionDate: new Date(), pdfKey: 'MKAN-CERT-2026-00002.pdf', issuedAt: new Date() }],
]);

const progressStore = new Map();
const auditEvents = [];

function buildSubjectTree(subj) {
  const subjLectures = [...lectures.values()].filter((l) => l.subjectId === subj.id);
  const teacherAssigns = subjectTeacherAssignments
    .filter((a) => a.subjectId === subj.id)
    .map((a) => ({ adminProfile: { userId: a.adminProfileUserId } }));
  return {
    ...subj,
    teacherAssignments: teacherAssigns,
    chapters: [
      {
        id: `chap-${subj.id}`,
        title: `Chapter ${subj.title}`,
        order: 1,
        subjectId: subj.id,
        subject: { ...subj, course: courses.get(subj.courseId) || null, batch: batches.get(subj.batchId) || null },
        topics: [
          {
            id: `topic-${subj.id}`,
            title: `Topic ${subj.title}`,
            order: 1,
            chapterId: `chap-${subj.id}`,
            lectures: subjLectures.map((l) => ({
              ...l,
              materials: [...materials.values()].filter((m) => m.lectureId === l.id),
              progressRecords: [],
            })),
          },
        ],
      },
    ],
  };
}

const mockPrisma = {
  user: {
    findUnique: async ({ where, select }) => {
      const u = users.get(where.id);
      if (!u) return null;
      if (!select) return { ...u };
      const out = {};
      for (const [k, v] of Object.entries(select)) if (v) out[k] = u[k];
      return out;
    },
  },
  adminBatchAssignment: {
    findFirst: async ({ where }) => {
      const uid = where?.adminProfile?.userId;
      const bid = where?.batchId;
      const match = adminBatchAssignments.find((a) => a.adminProfileUserId === uid && a.batchId === bid);
      return match ? { id: `${uid}:${bid}`, batchId: bid } : null;
    },
  },
  subjectTeacherAssignment: {
    findFirst: async ({ where }) => {
      const uid = where?.adminProfile?.userId;
      const sid = where?.subjectId;
      const match = subjectTeacherAssignments.find((a) => a.adminProfileUserId === uid && a.subjectId === sid);
      return match ? { id: `${uid}:${sid}`, subjectId: sid } : null;
    },
  },
  subject: {
    findUnique: async ({ where }) => {
      const s = subjects.get(where.id);
      if (!s) return null;
      return buildSubjectTree(s);
    },
    findMany: async ({ where }) => {
      let rows = [...subjects.values()];
      if (where?.courseId) rows = rows.filter((s) => s.courseId === where.courseId);
      if (where?.batchId && typeof where.batchId === 'string') {
        rows = rows.filter((s) => s.batchId === where.batchId);
      } else if (where?.batchId && where.batchId.not === null) {
        rows = rows.filter((s) => s.batchId !== null);
      }
      if (where?.batch?.adminAssignments?.some?.adminProfile?.userId) {
        const uid = where.batch.adminAssignments.some.adminProfile.userId;
        const allowedBatchIds = new Set(adminBatchAssignments.filter((a) => a.adminProfileUserId === uid).map((a) => a.batchId));
        rows = rows.filter((s) => s.batchId && allowedBatchIds.has(s.batchId));
      }
      return rows.map(buildSubjectTree);
    },
  },
  batch: {
    findUnique: async ({ where }) => {
      const b = batches.get(where.id);
      if (!b) return null;
      return {
        ...b,
        subjects: [...subjects.values()].filter((s) => s.batchId === b.id).map(buildSubjectTree),
      };
    },
  },
  course: {
    findUnique: async ({ where }) => {
      const c = courses.get(where.id);
      if (!c) return null;
      return {
        ...c,
        subjects: [...subjects.values()].filter((s) => s.courseId === c.id).map(buildSubjectTree),
      };
    },
  },
  lecture: {
    findMany: async ({ where }) => {
      const courseId = where?.topic?.chapter?.subject?.courseId;
      const batchId = where?.topic?.chapter?.subject?.batchId;
      return [...lectures.values()].filter((l) => {
        const s = subjects.get(l.subjectId);
        if (!s) return false;
        if (courseId && s.courseId !== courseId) return false;
        if (batchId && s.batchId !== batchId) return false;
        return true;
      });
    },
    findUnique: async ({ where }) => {
      const l = lectures.get(where.id);
      if (!l) return null;
      const subj = subjects.get(l.subjectId);
      const subjLectures = [...lectures.values()].filter((x) => x.subjectId === subj.id);
      return {
        ...l,
        materials: [...materials.values()].filter((m) => m.lectureId === l.id),
        topic: {
          id: `topic-${subj.id}`,
          title: `Topic ${subj.title}`,
          lectures: subjLectures,
          chapter: {
            id: `chap-${subj.id}`,
            title: `Chapter ${subj.title}`,
            subjectId: subj.id,
            subject: {
              ...subj,
              course: courses.get(subj.courseId) || null,
              batch: batches.get(subj.batchId) || null,
            },
          },
        },
      };
    },
  },
  material: {
    findUnique: async ({ where }) => {
      const m = materials.get(where.id);
      if (!m) return null;
      const l = lectures.get(m.lectureId);
      const subj = subjects.get(l.subjectId);
      return {
        ...m,
        lecture: {
          ...l,
          topic: {
            chapter: {
              subjectId: subj.id,
              subject: {
                courseId: subj.courseId,
                batchId: subj.batchId,
              },
            },
          },
        },
      };
    },
  },
  entitlement: {
    findFirst: async ({ where }) => {
      return (
        entitlements.find((e) => {
          if (e.userId !== where.userId) return false;
          if (where.productType && e.productType !== where.productType) return false;
          if (where.courseId && e.courseId !== where.courseId) return false;
          if (where.batchId && e.batchId !== where.batchId) return false;
          if (where.isActive !== undefined && e.isActive !== where.isActive) return false;
          return true;
        }) || null
      );
    },
  },
  certificate: {
    findUnique: async ({ where }) => {
      const c = certificates.get(where.id);
      if (!c) return null;
      const u = users.get(c.userId);
      return { ...c, user: { id: u.id, name: u.name, email: u.email } };
    },
  },
  lectureProgress: {
    findMany: async () => [],
    findUnique: async ({ where }) => progressStore.get(`${where.userId_lectureId.userId}:${where.userId_lectureId.lectureId}`) || null,
    upsert: async ({ where, create }) => {
      const key = `${where.userId_lectureId.userId}:${where.userId_lectureId.lectureId}`;
      progressStore.set(key, create);
      return create;
    },
  },
  batchAnnouncement: {
    create: async ({ data }) => ({ id: 'ann-1', ...data, createdAt: new Date() }),
  },
  auditEvent: {
    create: async ({ data }) => {
      const ev = { id: `aud-${auditEvents.length + 1}`, ...data, createdAt: new Date() };
      auditEvents.push(ev);
      return ev;
    },
  },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'next/server') return { NextResponse: MockNextResponse, NextRequest: class {} };
  if (request === 'next/headers') return { cookies: () => ({ get: () => undefined }) };
  if (request === '@prisma/client') return { Prisma: { JsonNull: null } };
  if (request === '@/lib/prisma') return mockPrisma;
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/rbac') return require(compiled.rbac);
  if (request === '@/lib/services/entitlementService') return require(compiled.entitlementService);
  if (request === '@/lib/auth/clientIp') return require(compiled.clientIp);
  if (request === '@/lib/audit/auditLogger') return require(compiled.auditLogger);
  if (!request.startsWith('.') && !path.isAbsolute(request) && !request.startsWith('@/')) {
    try {
      return originalLoad.call(this, require.resolve(request, { paths: [repoRoot] }), parent, isMain);
    } catch {
      // fall through
    }
  }
  return originalLoad.call(this, request, parent, isMain);
};

async function runTests() {
  const { signSessionToken } = require(compiled.session);
  const rbac = require(compiled.rbac);
  const lmsBatch = require(compiled.lmsBatch);
  const lmsCourse = require(compiled.lmsCourse);
  const lmsLecture = require(compiled.lmsLecture);
  const lmsMaterialView = require(compiled.lmsMaterialView);
  const lmsProgress = require(compiled.lmsProgress);
  const certDownload = require(compiled.certDownload);
  const adminBatchContent = require(compiled.adminBatchContent);

  const tok = (id, twoFactorVerified = true) => {
    const u = users.get(id);
    return signSessionToken({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      twoFactorVerified,
      tokenVersion: u.tokenVersion,
    });
  };

  const superTok = tok('super-1', true);
  const teacherATok = tok('teacher-a', true);
  const teacherBTok = tok('teacher-b', true);
  const teacherCTok = tok('teacher-c', true);
  const student1Tok = tok('student-1', false);
  const student2Tok = tok('student-2', false);

  let passed = 0;
  function check(cond, desc) {
    assert.ok(cond, `FAILED: ${desc}`);
    passed += 1;
    console.log(`  PASS: ${desc}`);
  }

  try {
    console.log('=== NEGATIVE AUTHORIZATION TESTS ===');

    // 1. Teacher A cannot access Teacher B's assigned batch
    const n1Lms = await lmsBatch.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'batch-2' } });
    const n1AdminGet = await adminBatchContent.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'batch-2' } });
    const n1AdminPost = await adminBatchContent.POST(
      makeReq({ method: 'POST', sessionToken: teacherATok, body: { title: 'X', content: 'Y' } }),
      { params: { id: 'batch-2' } }
    );
    const n1NonExistent = await lmsBatch.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'nonexistent-batch-id' } });
    check(
      n1Lms.status === 403 && n1AdminGet.status === 403 && n1AdminPost.status === 403 && n1NonExistent.status === 403,
      '1. Teacher A rejected (403) from Batch 2 and nonexistent batch without existence leak'
    );

    // 2. Teacher A cannot access standalone paid course
    const n2Course = await lmsCourse.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'course-standalone' } });
    const n2CourseMissing = await lmsCourse.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'course-missing' } });
    check(
      n2Course.status === 403 && n2CourseMissing.status === 403 && !(await n2Course.json()).course,
      '2. Teacher A rejected (403) from standalone paid course & missing course'
    );

    // 3. Teacher A cannot retrieve another teacher's paid lecture (Batch 2, Standalone, or B-only subject in Batch 1)
    const n3B2 = await lmsLecture.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'lec-b2-paid' } });
    const n3Standalone = await lmsLecture.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'lec-standalone-paid' } });
    const n3B1Only = await lmsLecture.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'lec-b1-only-paid' } });
    const n3Prog = await lmsProgress.POST(
      makeReq({ method: 'POST', sessionToken: teacherATok, body: { lectureId: 'lec-b2-paid', lastPositionSec: 120 } })
    );
    const n3Body = JSON.stringify([await n3B2.json(), await n3Standalone.json(), await n3B1Only.json()]);
    check(
      n3B2.status === 403 &&
        n3Standalone.status === 403 &&
        n3B1Only.status === 403 &&
        n3Prog.status === 403 &&
        !n3Body.includes('vid-b2-secret') &&
        !n3Body.includes('vid-standalone-secret') &&
        !n3Body.includes('vid-b1-only-secret'),
      '3. Teacher A rejected (403) from unassigned lectures & progress, leaking zero videoIds'
    );

    // 4. Teacher A cannot view another teacher's learning materials
    const n4B2 = await lmsMaterialView.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'mat-b2-paid' } });
    const n4Standalone = await lmsMaterialView.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'mat-standalone-paid' } });
    const n4B1Only = await lmsMaterialView.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'mat-b1-only-paid' } });
    check(
      n4B2.status === 403 && n4Standalone.status === 403 && n4B1Only.status === 403,
      '4. Teacher A rejected (403) from unassigned batch, standalone, and restricted-subject materials'
    );

    // 5. BATCH_ADMIN cannot download arbitrary student certificates
    const n5Cert1A = await certDownload.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'cert-1' } });
    const n5Cert2A = await certDownload.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'cert-2' } });
    const n5Cert1B = await certDownload.GET(makeReq({ sessionToken: teacherBTok }), { params: { id: 'cert-1' } });
    check(
      n5Cert1A.status === 403 && n5Cert2A.status === 403 && n5Cert1B.status === 403,
      '5. BATCH_ADMIN cannot download student certificates (403)'
    );

    // 6. Student 1 cannot access Student 2's certificate or unenrolled batch/content
    const n6Cert = await certDownload.GET(makeReq({ sessionToken: student1Tok }), { params: { id: 'cert-2' } });
    const n6Batch = await lmsBatch.GET(makeReq({ sessionToken: student1Tok }), { params: { id: 'batch-2' } });
    const n6Lec = await lmsLecture.GET(makeReq({ sessionToken: student1Tok }), { params: { id: 'lec-b2-paid' } });
    const n6Mat = await lmsMaterialView.GET(makeReq({ sessionToken: student1Tok }), { params: { id: 'mat-b2-paid' } });
    check(
      n6Cert.status === 403 && n6Batch.status === 403 && n6Lec.status === 403 && n6Mat.status === 403,
      '6. Student 1 rejected (403) from Student 2 certificate and unenrolled Batch 2 content'
    );

    // 7. Unassigned subject access rejected & subject permissions never bypass batch boundaries
    const n7SubjRestricted = await rbac.checkSubjectScope('teacher-a', 'BATCH_ADMIN', 'subj-b1-only');
    const n7RogueBatch = await rbac.checkSubjectScope('teacher-c', 'BATCH_ADMIN', 'subj-b2');
    const n7RogueStandalone = await rbac.checkSubjectScope('teacher-c', 'BATCH_ADMIN', 'subj-standalone');
    const n7CourseC = await lmsCourse.GET(makeReq({ sessionToken: teacherCTok }), { params: { id: 'course-standalone' } });
    const n7LecC = await lmsLecture.GET(makeReq({ sessionToken: teacherCTok }), { params: { id: 'lec-b2-paid' } });
    check(
      !n7SubjRestricted && !n7RogueBatch && !n7RogueStandalone && n7CourseC.status === 403 && n7LecC.status === 403,
      '7. Unassigned subject rejected & rogue SubjectTeacherAssignment cannot bypass batch restriction or standalone block'
    );

    // 8. Forged client-supplied batchId parameters do not bypass authorization
    const n8ForgedLec = await lmsLecture.GET(
      makeReq({ url: 'http://localhost:3000/api/lms/lecture/lec-b2-paid?batchId=batch-1', sessionToken: teacherATok }),
      { params: { id: 'lec-b2-paid' } }
    );
    const n8ForgedMat = await lmsMaterialView.GET(
      makeReq({ url: 'http://localhost:3000/api/lms/materials/mat-b2-paid/view?batchId=batch-1', sessionToken: teacherATok }),
      { params: { id: 'mat-b2-paid' } }
    );
    const n8ForgedCourse = await lmsCourse.GET(
      makeReq({ url: 'http://localhost:3000/api/lms/course/course-standalone?batchId=batch-1', sessionToken: teacherATok }),
      { params: { id: 'course-standalone' } }
    );
    check(
      n8ForgedLec.status === 403 && n8ForgedMat.status === 403 && n8ForgedCourse.status === 403,
      '8. Forged client-supplied batchId query params do not bypass server authorization'
    );

    console.log('\n=== POSITIVE AUTHORIZATION TESTS ===');

    // 1. Teacher A accesses own assigned Batch 1 & multi-batch Batch 3 (seeing only authorized subjects)
    const p1B1 = await lmsBatch.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'batch-1' } });
    const p1B1Body = await p1B1.json();
    const p1B1SubjIds = (p1B1Body.batch?.subjects || []).map((s) => s.id);
    const p1B3 = await lmsBatch.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'batch-3' } });
    const p1AdminB1 = await adminBatchContent.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'batch-1' } });
    const p1AdminB1Subjs = ((await p1AdminB1.json()).batch?.subjects || []).map((s) => s.id);
    check(
      p1B1.status === 200 &&
        p1B3.status === 200 &&
        p1AdminB1.status === 200 &&
        p1B1SubjIds.includes('subj-a1-only') &&
        p1B1SubjIds.includes('subj-b1-shared') &&
        !p1B1SubjIds.includes('subj-b1-only') &&
        !p1AdminB1Subjs.includes('subj-b1-only'),
      '1. Teacher A accesses assigned Batch 1 & Batch 3 (multi-batch) while Teacher B-only subject is filtered out'
    );

    // 2. Teacher A retains access to assigned course, lecture, and material
    const p2Course = await lmsCourse.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'course-linked' } });
    const p2CourseSubjIds = ((await p2Course.json()).course?.subjects || []).map((s) => s.id);
    const p2Lec = await lmsLecture.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'lec-a1-paid' } });
    const p2Mat = await lmsMaterialView.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'mat-a1-paid' } });
    check(
      p2Course.status === 200 &&
        p2CourseSubjIds.includes('subj-a1-only') &&
        !p2CourseSubjIds.includes('subj-cross-b2') &&
        p2Lec.status === 200 &&
        (await p2Lec.json()).lecture.videoId === 'vid-a1-secret' &&
        p2Mat.status === 200,
      '2. Teacher A accesses linked course (only own batch subjects), assigned lecture, and assigned material'
    );

    // 3. Multi-teacher shared batch & subject isolation for Teacher B
    const p3B1 = await lmsBatch.GET(makeReq({ sessionToken: teacherBTok }), { params: { id: 'batch-1' } });
    const p3B1Subjs = ((await p3B1.json()).batch?.subjects || []).map((s) => s.id);
    const p3B2 = await lmsBatch.GET(makeReq({ sessionToken: teacherBTok }), { params: { id: 'batch-2' } });
    const p3LecB1Only = await lmsLecture.GET(makeReq({ sessionToken: teacherBTok }), { params: { id: 'lec-b1-only-paid' } });
    const p3LecA1Denied = await lmsLecture.GET(makeReq({ sessionToken: teacherBTok }), { params: { id: 'lec-a1-paid' } });
    const p3MatB1Only = await lmsMaterialView.GET(makeReq({ sessionToken: teacherBTok }), { params: { id: 'mat-b1-only-paid' } });
    check(
      p3B1.status === 200 &&
        p3B2.status === 200 &&
        p3B1Subjs.includes('subj-b1-only') &&
        p3B1Subjs.includes('subj-b1-shared') &&
        !p3B1Subjs.includes('subj-a1-only') &&
        p3LecB1Only.status === 200 &&
        p3LecA1Denied.status === 403 &&
        p3MatB1Only.status === 200,
      '3. Multi-teacher shared Batch 1 respects Teacher B permissions and isolates Teacher A-only subject'
    );

    // 4. Students retain access to enrolled content, public demo content, and own certificates
    const p4Batch = await lmsBatch.GET(makeReq({ sessionToken: student1Tok }), { params: { id: 'batch-1' } });
    const p4BatchBody = await p4Batch.json();
    const p4Course = await lmsCourse.GET(makeReq({ sessionToken: student1Tok }), { params: { id: 'course-standalone' } });
    const p4Lec = await lmsLecture.GET(makeReq({ sessionToken: student1Tok }), { params: { id: 'lec-standalone-paid' } });
    const p4Demo = await lmsLecture.GET(makeReq({ sessionToken: student2Tok }), { params: { id: 'lec-demo-public' } });
    const p4Mat = await lmsMaterialView.GET(makeReq({ sessionToken: student1Tok }), { params: { id: 'mat-standalone-paid' } });
    const p4Cert = await certDownload.GET(makeReq({ sessionToken: student1Tok }), { params: { id: 'cert-1' } });
    check(
      p4Batch.status === 200 &&
        (p4BatchBody.batch?.subjects || []).length === 3 &&
        p4Course.status === 200 &&
        p4Lec.status === 200 &&
        p4Demo.status === 200 &&
        p4Mat.status === 200 &&
        p4Cert.status === 200,
      '4. Enrolled student accesses all batch subjects, standalone course, materials, demo lectures, and own certificate'
    );

    // 5. SUPER_ADMIN retains unrestricted access across all resources
    const p5B2 = await lmsBatch.GET(makeReq({ sessionToken: superTok }), { params: { id: 'batch-2' } });
    const p5Course = await lmsCourse.GET(makeReq({ sessionToken: superTok }), { params: { id: 'course-standalone' } });
    const p5Lec = await lmsLecture.GET(makeReq({ sessionToken: superTok }), { params: { id: 'lec-b2-paid' } });
    const p5Mat = await lmsMaterialView.GET(makeReq({ sessionToken: superTok }), { params: { id: 'mat-standalone-paid' } });
    const p5Cert = await certDownload.GET(makeReq({ sessionToken: superTok }), { params: { id: 'cert-2' } });
    check(
      p5B2.status === 200 && p5Course.status === 200 && p5Lec.status === 200 && p5Mat.status === 200 && p5Cert.status === 200,
      '5. SUPER_ADMIN retains academy-wide access across all batches, courses, lectures, materials, and certificates'
    );

    console.log('\n=== D.2 / D.3B / D.3D INTERACTION REGRESSION CHECKS ===');

    // Unverified 2FA admin session (e.g. post-Google OAuth) denied across LMS & certificates
    const unverifiedAdminTok = tok('teacher-a', false);
    const rUnverLms = await lmsBatch.GET(makeReq({ sessionToken: unverifiedAdminTok }), { params: { id: 'batch-1' } });
    check(rUnverLms.status === 401, 'Regression: unverified 2FA admin token rejected (401) on LMS routes');

    // tokenVersion increment (e.g. password reset / reset-auth) invalidates active Teacher A session across LMS
    const staleTeacherATok = teacherATok;
    users.get('teacher-a').tokenVersion += 1;
    const rStaleBatch = await lmsBatch.GET(makeReq({ sessionToken: staleTeacherATok }), { params: { id: 'batch-1' } });
    const rStaleLec = await lmsLecture.GET(makeReq({ sessionToken: staleTeacherATok }), { params: { id: 'lec-a1-paid' } });
    check(
      rStaleBatch.status === 401 && rStaleLec.status === 401,
      'Regression (D.2): tokenVersion increment immediately invalidates Teacher A LMS access (401)'
    );
    users.get('teacher-a').tokenVersion -= 1;

    // mustChangePassword lock blocks Teacher A on LMS routes
    users.get('teacher-a').mustChangePassword = true;
    const rMustChange = await lmsBatch.GET(makeReq({ sessionToken: teacherATok }), { params: { id: 'batch-1' } });
    check(rMustChange.status === 401, 'Regression (D.2): mustChangePassword=true blocks Teacher A LMS access (401)');
    users.get('teacher-a').mustChangePassword = false;

    // D.3D regression: admin/batch/[id]/content ignores spoofed XFF via resolveClientIp
    const logRes = await adminBatchContent.POST(
      makeReq({
        method: 'POST',
        sessionToken: teacherATok,
        body: { title: 'Exam Update', content: 'Schedule posted' },
        headers: { 'x-forwarded-for': '203.0.113.250' },
      }),
      { params: { id: 'batch-1' } }
    );
    const lastAudit = auditEvents[auditEvents.length - 1];
    check(
      logRes.status === 200 && lastAudit && lastAudit.ipAddress === '127.0.0.1',
      'Regression (D.3D): batch content audit uses resolveClientIp(req).auditIp ignoring spoofed X-Forwarded-For'
    );

    console.log(`\nALL PHASE D.5 RBAC ISOLATION TESTS PASSED: ${passed}/${passed}`);
  } finally {
    Module._load = originalLoad;
    fs.rmSync(compiledDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
