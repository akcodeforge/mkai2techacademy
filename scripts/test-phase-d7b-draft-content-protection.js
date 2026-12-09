/**
 * Security & Regression Test Suite — Phase D.7B
 * Student Draft Lecture & Material Access Protection
 *
 * Compiles the real TypeScript auth/RBAC, EntitlementService, and Next.js App Router
 * handlers into a temporary directory and runs 20 isolated security scenarios
 * (10 negative, 7 positive, 3 regression) with an in-memory mock Prisma store.
 *
 * No live database writes are performed.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');

const repoRoot = path.resolve(__dirname, '..');
process.env.NODE_ENV = 'test';
process.env.NEXTAUTH_SECRET = 'isolated_phase_d7b_jwt_secret_minimum_32_bytes';

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d7b-tests-'));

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
  lectureRoute: transpileFile('src/app/api/lms/lecture/[id]/route.ts', 'lectureRoute.js'),
  materialViewRoute: transpileFile('src/app/api/lms/materials/[id]/view/route.ts', 'materialViewRoute.js'),
  progressRoute: transpileFile('src/app/api/lms/progress/route.ts', 'progressRoute.js'),
  dashboardRoute: transpileFile('src/app/api/student/dashboard/route.ts', 'dashboardRoute.js'),
  batchRoute: transpileFile('src/app/api/lms/batch/[id]/route.ts', 'batchRoute.js'),
  courseRoute: transpileFile('src/app/api/lms/course/[id]/route.ts', 'courseRoute.js'),
  certificateDownloadRoute: transpileFile('src/app/api/student/certificates/[id]/download/route.ts', 'certificateDownloadRoute.js'),
  publicBatchesRoute: transpileFile('src/app/api/public/batches/route.ts', 'publicBatchesRoute.js'),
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

// Synthetic fixtures (strictly non-production)
const USERS = {
  enrolledStudent: {
    id: 'stu-enrolled-1',
    name: 'Enrolled Student',
    email: 'enrolled.student@example.invalid',
    role: 'STUDENT',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    twoFactorEnabled: false,
    streakCount: 3,
  },
  unentitledStudent: {
    id: 'stu-unentitled-2',
    name: 'Unentitled Student',
    email: 'unentitled.student@example.invalid',
    role: 'STUDENT',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    twoFactorEnabled: false,
    streakCount: 0,
  },
  superAdmin: {
    id: 'super-admin-1',
    name: 'Super Admin',
    email: 'super.admin@example.invalid',
    role: 'SUPER_ADMIN',
    isActive: true,
    deletedAt: null,
    tokenVersion: 2,
    mustChangePassword: false,
    twoFactorEnabled: true,
  },
  assignedBatchAdmin: {
    id: 'batch-admin-a',
    name: 'Batch A Admin',
    email: 'batcha.admin@example.invalid',
    role: 'BATCH_ADMIN',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    twoFactorEnabled: true,
    adminProfile: {
      id: 'admin-prof-a',
      userId: 'batch-admin-a',
      designation: 'Physics Lead',
      phone: '+91-9999999999',
      inactivityTimeoutMins: 30,
      permission: {
        canManageContent: true,
        canViewAnalytics: true,
        canRespondDoubts: true,
      },
    },
  },
  unassignedBatchAdmin: {
    id: 'batch-admin-b',
    name: 'Batch B Admin',
    email: 'batchb.admin@example.invalid',
    role: 'BATCH_ADMIN',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
    twoFactorEnabled: true,
    adminProfile: {
      id: 'admin-prof-b',
      userId: 'batch-admin-b',
      designation: 'Chemistry Lead',
      phone: '+91-8888888888',
      inactivityTimeoutMins: 30,
      permission: {
        canManageContent: true,
        canViewAnalytics: true,
        canRespondDoubts: true,
      },
    },
  },
  mustChangeAdmin: {
    id: 'admin-must-change',
    name: 'Must Change Admin',
    email: 'mustchange@example.invalid',
    role: 'BATCH_ADMIN',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: true,
    twoFactorEnabled: true,
  },
};

const CANARY_SECRETS = {
  draftPaidVideoId: 'yt-secret-draft-paid-video-9911',
  draftPaidTitle: 'CANARY_DRAFT_PAID_LECTURE_TITLE',
  draftPaidMaterialKey: 's3://private-canary-bucket/drafts/secret-paid-notes.pdf',
  draftPaidMaterialTitle: 'CANARY_DRAFT_PAID_PDF_TITLE',
  draftDemoVideoId: 'yt-secret-draft-demo-video-9922',
  draftDemoTitle: 'CANARY_DRAFT_DEMO_LECTURE_TITLE',
  draftDemoMaterialKey: 's3://private-canary-bucket/drafts/secret-demo-notes.pdf',
  draftFreeVideoId: 'yt-secret-draft-free-video-9933',
  draftFreeTitle: 'CANARY_DRAFT_FREE_LECTURE_TITLE',
  draftFreeMaterialKey: 's3://private-canary-bucket/drafts/secret-free-notes.pdf',
  adminPhone: '+91-9999999999',
  adminEmail: 'batcha.admin@example.invalid',
};

const SUBJECT_BATCH_A = {
  id: 'sub-a',
  title: 'Physics Batch A',
  name: 'Physics Batch A',
  batchId: 'batch-a',
  courseId: null,
  batch: { id: 'batch-a', name: 'Batch A', slug: 'batch-a' },
  course: null,
};

const SUBJECT_COURSE_A = {
  id: 'sub-course-a',
  title: 'Course A Subject',
  name: 'Course A Subject',
  batchId: null,
  courseId: 'course-a',
  batch: null,
  course: { id: 'course-a', title: 'Course A', slug: 'course-a' },
};

const TOPIC_BATCH_A = {
  id: 'topic-a',
  title: 'Kinematics',
  chapterId: 'chap-a',
  chapter: {
    id: 'chap-a',
    title: 'Mechanics',
    subjectId: 'sub-a',
    subject: SUBJECT_BATCH_A,
  },
  lectures: [
    { id: 'lec-pub-paid', title: 'Published Paid Lecture', orderIndex: 1, durationSec: 1200, isDemo: false, isPublished: true },
    { id: 'lec-draft-paid', title: CANARY_SECRETS.draftPaidTitle, orderIndex: 2, durationSec: 1500, isDemo: false, isPublished: false },
    { id: 'lec-draft-demo', title: CANARY_SECRETS.draftDemoTitle, orderIndex: 3, durationSec: 900, isDemo: true, isPublished: false },
    { id: 'lec-pub-demo', title: 'Published Demo Lecture', orderIndex: 5, durationSec: 600, isDemo: true, isPublished: true },
  ],
};

const TOPIC_COURSE_A = {
  id: 'topic-course-a',
  title: 'Free & Course Intro',
  chapterId: 'chap-course-a',
  chapter: {
    id: 'chap-course-a',
    title: 'Foundations',
    subjectId: 'sub-course-a',
    subject: SUBJECT_COURSE_A,
  },
  lectures: [
    { id: 'lec-draft-free', title: CANARY_SECRETS.draftFreeTitle, orderIndex: 4, durationSec: 800, isDemo: false, isPublished: false },
    { id: 'lec-pub-free', title: 'Published Free Learning Lecture', orderIndex: 6, durationSec: 700, isDemo: false, isPublished: true },
  ],
};

const LECTURES = {
  'lec-pub-paid': {
    id: 'lec-pub-paid',
    title: 'Published Paid Lecture',
    videoProvider: 'YOUTUBE',
    videoId: 'yt-pub-paid-1001',
    durationSec: 1200,
    orderIndex: 1,
    isDemo: false,
    isFreeLearning: false,
    isPublished: true,
    topicId: 'topic-a',
    topic: TOPIC_BATCH_A,
    materials: [
      { id: 'mat-pub-paid', title: 'Published Paid Notes', fileSizeMb: 2.5, fileKey: 's3://bucket/pub-paid.pdf', orderIndex: 1 },
    ],
    createdAt: new Date('2026-11-10T00:00:00Z'),
  },
  'lec-draft-paid': {
    id: 'lec-draft-paid',
    title: CANARY_SECRETS.draftPaidTitle,
    videoProvider: 'YOUTUBE',
    videoId: CANARY_SECRETS.draftPaidVideoId,
    durationSec: 1500,
    orderIndex: 2,
    isDemo: false,
    isFreeLearning: false,
    isPublished: false,
    topicId: 'topic-a',
    topic: TOPIC_BATCH_A,
    materials: [
      { id: 'mat-draft-paid', title: CANARY_SECRETS.draftPaidMaterialTitle, fileSizeMb: 3.1, fileKey: CANARY_SECRETS.draftPaidMaterialKey, orderIndex: 1 },
    ],
    createdAt: new Date('2026-11-11T00:00:00Z'),
  },
  'lec-draft-demo': {
    id: 'lec-draft-demo',
    title: CANARY_SECRETS.draftDemoTitle,
    videoProvider: 'YOUTUBE',
    videoId: CANARY_SECRETS.draftDemoVideoId,
    durationSec: 900,
    orderIndex: 3,
    isDemo: true,
    isFreeLearning: false,
    isPublished: false,
    topicId: 'topic-a',
    topic: TOPIC_BATCH_A,
    materials: [
      { id: 'mat-draft-demo', title: 'CANARY_DRAFT_DEMO_PDF', fileSizeMb: 1.2, fileKey: CANARY_SECRETS.draftDemoMaterialKey, orderIndex: 1 },
    ],
    createdAt: new Date('2026-11-11T00:00:00Z'),
  },
  'lec-draft-free': {
    id: 'lec-draft-free',
    title: CANARY_SECRETS.draftFreeTitle,
    videoProvider: 'YOUTUBE',
    videoId: CANARY_SECRETS.draftFreeVideoId,
    durationSec: 800,
    orderIndex: 4,
    isDemo: false,
    isFreeLearning: true,
    isPublished: false,
    topicId: 'topic-course-a',
    topic: TOPIC_COURSE_A,
    materials: [
      { id: 'mat-draft-free', title: 'CANARY_DRAFT_FREE_PDF', fileSizeMb: 1.8, fileKey: CANARY_SECRETS.draftFreeMaterialKey, orderIndex: 1 },
    ],
    createdAt: new Date('2026-11-11T00:00:00Z'),
  },
  'lec-pub-demo': {
    id: 'lec-pub-demo',
    title: 'Published Demo Lecture',
    videoProvider: 'YOUTUBE',
    videoId: 'yt-pub-demo-2001',
    durationSec: 600,
    orderIndex: 5,
    isDemo: true,
    isFreeLearning: false,
    isPublished: true,
    topicId: 'topic-a',
    topic: TOPIC_BATCH_A,
    materials: [
      { id: 'mat-pub-demo', title: 'Published Demo Notes', fileSizeMb: 1.1, fileKey: 's3://bucket/pub-demo.pdf', orderIndex: 1 },
    ],
    createdAt: new Date('2026-11-10T00:00:00Z'),
  },
  'lec-pub-free': {
    id: 'lec-pub-free',
    title: 'Published Free Learning Lecture',
    videoProvider: 'YOUTUBE',
    videoId: 'yt-pub-free-3001',
    durationSec: 700,
    orderIndex: 6,
    isDemo: false,
    isFreeLearning: true,
    isPublished: true,
    topicId: 'topic-course-a',
    topic: TOPIC_COURSE_A,
    materials: [
      { id: 'mat-pub-free', title: 'Published Free Notes', fileSizeMb: 1.4, fileKey: 's3://bucket/pub-free.pdf', orderIndex: 1 },
    ],
    createdAt: new Date('2026-11-10T00:00:00Z'),
  },
};

const MATERIALS = {
  'mat-pub-paid': {
    id: 'mat-pub-paid',
    title: 'Published Paid Notes',
    fileKey: 's3://bucket/pub-paid.pdf',
    fileSizeMb: 2.5,
    lectureId: 'lec-pub-paid',
    lecture: LECTURES['lec-pub-paid'],
  },
  'mat-draft-paid': {
    id: 'mat-draft-paid',
    title: CANARY_SECRETS.draftPaidMaterialTitle,
    fileKey: CANARY_SECRETS.draftPaidMaterialKey,
    fileSizeMb: 3.1,
    lectureId: 'lec-draft-paid',
    lecture: LECTURES['lec-draft-paid'],
  },
  'mat-draft-demo': {
    id: 'mat-draft-demo',
    title: 'CANARY_DRAFT_DEMO_PDF',
    fileKey: CANARY_SECRETS.draftDemoMaterialKey,
    fileSizeMb: 1.2,
    lectureId: 'lec-draft-demo',
    lecture: LECTURES['lec-draft-demo'],
  },
  'mat-draft-free': {
    id: 'mat-draft-free',
    title: 'CANARY_DRAFT_FREE_PDF',
    fileKey: CANARY_SECRETS.draftFreeMaterialKey,
    fileSizeMb: 1.8,
    lectureId: 'lec-draft-free',
    lecture: LECTURES['lec-draft-free'],
  },
  'mat-pub-demo': {
    id: 'mat-pub-demo',
    title: 'Published Demo Notes',
    fileKey: 's3://bucket/pub-demo.pdf',
    fileSizeMb: 1.1,
    lectureId: 'lec-pub-demo',
    lecture: LECTURES['lec-pub-demo'],
  },
  'mat-pub-free': {
    id: 'mat-pub-free',
    title: 'Published Free Notes',
    fileKey: 's3://bucket/pub-free.pdf',
    fileSizeMb: 1.4,
    lectureId: 'lec-pub-free',
    lecture: LECTURES['lec-pub-free'],
  },
};

// Track dashboard query predicates to verify isPublished: true enforcement
let capturedQueries = [];
let mockLastProgressLecture = null;

function applyPrismaSelect(row, select) {
  if (!row || !select) return row;
  const out = {};
  for (const [key, spec] of Object.entries(select)) {
    if (!spec) continue;
    if (spec === true) {
      out[key] = row[key];
    } else if (typeof spec === 'object' && row[key] !== undefined) {
      if (Array.isArray(row[key])) {
        out[key] = row[key].map((item) => (spec.select ? applyPrismaSelect(item, spec.select) : item));
      } else if (row[key] && typeof row[key] === 'object') {
        out[key] = spec.select ? applyPrismaSelect(row[key], spec.select) : row[key];
      } else {
        out[key] = row[key];
      }
    }
  }
  return out;
}

const mockPrisma = {
  user: {
    async findUnique({ where }) {
      const match = Object.values(USERS).find((u) => u.id === where.id || u.email === where.email);
      return match || null;
    },
  },
  adminBatchAssignment: {
    async findFirst({ where }) {
      if (where.adminProfile?.userId === 'batch-admin-a' && where.batchId === 'batch-a') {
        return { id: 'assign-a', batchId: 'batch-a', adminProfileId: 'admin-prof-a' };
      }
      return null;
    },
  },
  subject: {
    async findUnique({ where }) {
      if (where.id === 'sub-a') return { id: 'sub-a', batchId: 'batch-a' };
      return null;
    },
    async findMany({ where }) {
      if (where?.batch?.adminAssignments?.some?.adminProfile?.userId === 'batch-admin-a') {
        return [{ id: 'sub-a', batchId: 'batch-a' }];
      }
      if (where?.batchId === 'batch-a') {
        return [{ id: 'sub-a', batchId: 'batch-a' }];
      }
      return [];
    },
  },
  batch: {
    async count() {
      return 1;
    },
    async findUnique({ where }) {
      if (where.id === 'batch-a') {
        return {
          id: 'batch-a',
          name: 'Batch A',
          slug: 'batch-a',
          description: 'Batch A desc',
          targetExam: 'JEE',
          category: { id: 'cat-1', name: 'JEE', slug: 'jee' },
          subjects: [
            {
              id: 'sub-a',
              name: 'Physics Batch A',
              lectures: [
                { id: 'lec-pub-paid', title: 'Published Paid Lecture', durationSec: 1200, orderIndex: 1, isDemo: false, materials: [] },
              ],
            },
          ],
          adminAssignments: [
            {
              adminProfile: {
                designation: 'Physics Lead',
                user: { name: 'Batch A Admin' },
              },
            },
          ],
        };
      }
      return null;
    },
    async findMany({ select }) {
      const fullBatch = {
        id: 'batch-a',
        name: 'Batch A',
        slug: 'batch-a',
        description: 'Public description',
        targetExam: 'JEE',
        categoryId: 'cat-1',
        isPublished: true,
        basePrice: 10000,
        discountedPrice: 7999,
        validityType: 'YEAR_1',
        customDays: null,
        startDate: new Date('2026-11-15T00:00:00Z'),
        endDate: new Date('2027-11-15T00:00:00Z'),
        createdAt: new Date('2026-11-01T00:00:00Z'),
        category: { id: 'cat-1', name: 'JEE', slug: 'jee' },
        adminAssignments: [
          {
            id: 'assign-a',
            adminProfile: {
              id: 'admin-prof-a',
              designation: 'Physics Lead',
              phone: CANARY_SECRETS.adminPhone,
              user: {
                id: 'batch-admin-a',
                name: 'Batch A Admin',
                email: CANARY_SECRETS.adminEmail,
              },
            },
          },
        ],
        subjects: [
          {
            id: 'sub-a',
            name: 'Physics',
            description: 'Mechanics',
            orderIndex: 1,
            _count: { lectures: 1 },
          },
        ],
      };
      return [select ? applyPrismaSelect(fullBatch, select) : fullBatch];
    },
  },
  course: {
    async findUnique({ where }) {
      if (where.id === 'course-a') {
        return {
          id: 'course-a',
          title: 'Course A',
          slug: 'course-a',
          description: 'Course A desc',
          category: { id: 'cat-1', name: 'JEE', slug: 'jee' },
          lectures: [],
        };
      }
      return null;
    },
  },
  entitlement: {
    async findFirst({ where }) {
      const userId = where?.userId;
      const batchId = where?.batchId;
      const courseId = where?.courseId;
      if (userId === 'stu-enrolled-1' && (batchId === 'batch-a' || courseId === 'course-a')) {
        return {
          id: 'ent-1',
          userId: 'stu-enrolled-1',
          batchId: batchId || 'batch-a',
          courseId: courseId || null,
          status: 'ACTIVE',
          validUntil: new Date(Date.now() + 86400000 * 30),
        };
      }
      return null;
    },
    async findMany({ where }) {
      if (where?.userId === 'stu-enrolled-1') {
        return [
          {
            id: 'ent-1',
            userId: 'stu-enrolled-1',
            status: 'ACTIVE',
            validUntil: new Date(Date.now() + 86400000 * 30),
            batchId: 'batch-a',
            courseId: null,
            batch: {
              id: 'batch-a',
              name: 'Batch A',
              slug: 'batch-a',
              subjects: [{ id: 'sub-a', name: 'Physics Batch A' }],
            },
            course: null,
          },
        ];
      }
      return [];
    },
  },
  lecture: {
    async findUnique({ where, select }) {
      const lec = LECTURES[where.id] || null;
      if (!lec) return null;
      return select ? applyPrismaSelect(lec, select) : lec;
    },
    async findMany(args = {}) {
      capturedQueries.push({ model: 'lecture.findMany', args });
      const where = args.where || {};
      const rows = Object.values(LECTURES).filter((lec) => {
        if (typeof where.isPublished === 'boolean' && lec.isPublished !== where.isPublished) {
          return false;
        }
        const sub = lec.topic?.chapter?.subject;
        const subjectFilter = where.topic?.chapter?.subject;
        if (subjectFilter) {
          if (Array.isArray(subjectFilter.OR)) {
            const ok = subjectFilter.OR.some((clause) => {
              if (clause.batchId?.in) return clause.batchId.in.includes(sub?.batchId);
              if (clause.courseId?.in) return clause.courseId.in.includes(sub?.courseId);
              return false;
            });
            if (!ok) return false;
          }
          if (subjectFilter.batchId?.in && !subjectFilter.batchId.in.includes(sub?.batchId)) return false;
          if (subjectFilter.courseId?.in && !subjectFilter.courseId.in.includes(sub?.courseId)) return false;
        }
        if (where.topic?.chapter?.subjectId?.in && !where.topic.chapter.subjectId.in.includes(sub?.id)) {
          return false;
        }
        return true;
      });
      return args.select ? rows.map((r) => applyPrismaSelect(r, args.select)) : rows;
    },
  },
  material: {
    async findUnique({ where }) {
      return MATERIALS[where.id] || null;
    },
    async findMany(args = {}) {
      capturedQueries.push({ model: 'material.findMany', args });
      const where = args.where || {};
      const ids = where.lectureId?.in;
      return Object.values(MATERIALS).filter((m) => (!ids ? true : ids.includes(m.lectureId)));
    },
  },
  lectureProgress: {
    async findUnique() {
      return null;
    },
    async findFirst() {
      if (!mockLastProgressLecture) return null;
      return {
        id: 'prog-1',
        userId: 'stu-enrolled-1',
        lectureId: mockLastProgressLecture.id,
        lastPositionSec: 120,
        completed: false,
        updatedAt: new Date(),
        lecture: {
          ...mockLastProgressLecture,
          subject: { id: 'sub-a', name: 'Physics Batch A', batch: { name: 'Batch A', slug: 'batch-a' } },
          course: null,
        },
      };
    },
    async findMany() {
      return [];
    },
    async upsert({ create }) {
      return {
        id: 'prog-upserted',
        userId: create.userId,
        lectureId: create.lectureId,
        lastPositionSec: create.lastPositionSec,
        completed: create.completed,
        completedAt: create.completedAt,
      };
    },
  },
  certificate: {
    async findUnique({ where }) {
      if (where.id === 'cert-stu-1') {
        return {
          id: 'cert-stu-1',
          userId: 'stu-enrolled-1',
          certificateNumber: 'MKAI2-2026-0001',
          courseName: 'Batch A',
          studentName: 'Enrolled Student',
          issuedAt: new Date('2026-11-12T00:00:00Z'),
        };
      }
      return null;
    },
  },
  notification: {
    async count() {
      return 0;
    },
  },
  ticket: {
    async count() {
      return 0;
    },
  },
  auditLog: {
    async create() {
      return { id: 'audit-1' };
    },
  },
};

// Wire Module._load interceptions cleanly
const repoRequire = Module.createRequire(path.join(repoRoot, 'package.json'));
const builtinSet = new Set(Module.builtinModules);
const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === 'next/server') return mockNextServer;
  if (request === 'next/headers') return mockNextHeaders;
  if (request === '@/lib/prisma') return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/rbac') return require(compiled.rbac);
  if (request === '@/lib/services/entitlementService') return require(compiled.entitlementService);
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
const { GET: getLecture } = require(compiled.lectureRoute);
const { GET: getMaterialView } = require(compiled.materialViewRoute);
const { POST: postProgress } = require(compiled.progressRoute);
const { GET: getDashboard } = require(compiled.dashboardRoute);
const { GET: getBatch } = require(compiled.batchRoute);
const { GET: getCourse } = require(compiled.courseRoute);
const { GET: downloadCertificate } = require(compiled.certificateDownloadRoute);
const { GET: getPublicBatches } = require(compiled.publicBatchesRoute);

function setSession(user, overrides = {}) {
  const payload = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    tokenVersion: overrides.tokenVersion ?? user.tokenVersion,
    twoFactorVerified: overrides.twoFactorVerified ?? true,
    mustChangePassword: overrides.mustChangePassword ?? user.mustChangePassword,
  };
  mockCookiesState.token = signSessionToken(payload);
}

function makeReq(url = 'http://localhost:3000/api/test', bodyObj = null) {
  return {
    url,
    headers: new Headers(),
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

function assertNoLeakage(body) {
  const serialized = JSON.stringify(body);
  for (const [label, canary] of Object.entries(CANARY_SECRETS)) {
    assert(
      !serialized.includes(canary),
      `Security breach: response leaked canary ${label}: ${serialized}`
    );
  }
  assert(!serialized.includes('videoId'), `Security breach: key "videoId" leaked in error body: ${serialized}`);
  assert(!serialized.includes('fileKey'), `Security breach: key "fileKey" leaked in error body: ${serialized}`);
  assert(!serialized.includes('signedUrl'), `Security breach: key "signedUrl" leaked in error body: ${serialized}`);
  assert(!serialized.includes('lectureTitle'), `Security breach: key "lectureTitle" leaked in error body: ${serialized}`);
  assert(!serialized.includes('navigation'), `Security breach: key "navigation" leaked in error body: ${serialized}`);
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
  // ---- NEGATIVE TESTS (1-10) ----
  await runTest(1, 'Enrolled student requests unpublished paid lecture -> 403', async () => {
    setSession(USERS.enrolledStudent);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.body.isEnrolled, false);
  });

  await runTest(2, 'Enrolled student requests unpublished lecture via direct UUID (GET + progress + dashboard)', async () => {
    setSession(USERS.enrolledStudent);
    const lecRes = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    assert.strictEqual(lecRes.status, 403);

    const progRes = await postProgress(makeReq('http://localhost:3000/api/lms/progress', { lectureId: 'lec-draft-paid', lastPositionSec: 45 }));
    assert.strictEqual(progRes.status, 403);

    capturedQueries = [];
    mockLastProgressLecture = LECTURES['lec-draft-paid'];
    const dashRes = await getDashboard(makeReq('http://localhost:3000/api/student/dashboard'));
    assert.strictEqual(dashRes.status, 200);
    assert.strictEqual(dashRes.body.data.continueLearning, null, 'continueLearning must exclude unpublished lecture');
    const serializedDash = JSON.stringify(dashRes.body);
    assert(!serializedDash.includes('mat-draft-paid'), 'studyMaterials must exclude draft lecture material');
    assert(!serializedDash.includes(CANARY_SECRETS.draftPaidMaterialKey), 'studyMaterials must not expose draft material fileKey');
    assert(!serializedDash.includes(CANARY_SECRETS.draftPaidTitle), 'dashboard must not expose draft lecture title');
    const lectureQueries = capturedQueries.filter((q) => q.model === 'lecture.findMany');
    assert(lectureQueries.length >= 2, 'expected dashboard lecture.findMany queries');
    for (const q of lectureQueries) {
      assert.strictEqual(q.args?.where?.isPublished, true, 'every student dashboard lecture query must filter isPublished: true');
    }
    mockLastProgressLecture = null;
  });

  await runTest(3, 'Enrolled student requests material belonging to unpublished lecture -> 403', async () => {
    setSession(USERS.enrolledStudent);
    const res = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.body.isEnrolled, false);
  });

  await runTest(4, 'Student requests unpublished demo lecture (isDemo=true, isPublished=false) -> 403', async () => {
    setSession(USERS.enrolledStudent);
    const enrolledRes = await getLecture(makeReq(), { params: { id: 'lec-draft-demo' } });
    assert.strictEqual(enrolledRes.status, 403);

    setSession(USERS.unentitledStudent);
    const unentitledRes = await getLecture(makeReq(), { params: { id: 'lec-draft-demo' } });
    assert.strictEqual(unentitledRes.status, 403);
  });

  await runTest(5, 'Student requests unpublished free-learning lecture (isFreeLearning=true, isPublished=false) -> 403', async () => {
    setSession(USERS.enrolledStudent);
    const enrolledRes = await getLecture(makeReq(), { params: { id: 'lec-draft-free' } });
    assert.strictEqual(enrolledRes.status, 403);

    setSession(USERS.unentitledStudent);
    const unentitledRes = await getLecture(makeReq(), { params: { id: 'lec-draft-free' } });
    assert.strictEqual(unentitledRes.status, 403);
  });

  await runTest(6, 'Student requests material through unpublished demo & free-learning lecture resource IDs -> 403', async () => {
    setSession(USERS.enrolledStudent);
    const demoMatRes = await getMaterialView(makeReq(), { params: { id: 'mat-draft-demo' } });
    assert.strictEqual(demoMatRes.status, 403);

    const freeMatRes = await getMaterialView(makeReq(), { params: { id: 'mat-draft-free' } });
    assert.strictEqual(freeMatRes.status, 403);
  });

  await runTest(7, 'Unentitled student requests published paid lecture & material -> 403', async () => {
    setSession(USERS.unentitledStudent);
    const lecRes = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    assert.strictEqual(lecRes.status, 403);

    const matRes = await getMaterialView(makeReq(), { params: { id: 'mat-pub-paid' } });
    assert.strictEqual(matRes.status, 403);
  });

  await runTest(8, 'Unpublished lecture rejection leaks zero videoId, lecture title, materials, or navigation', async () => {
    setSession(USERS.enrolledStudent);
    for (const id of ['lec-draft-paid', 'lec-draft-demo', 'lec-draft-free']) {
      const res = await getLecture(makeReq(), { params: { id } });
      assert.strictEqual(res.status, 403);
      assertNoLeakage(res.body);
      assert.strictEqual(res.body.lecture, undefined);
      assert.strictEqual(res.body.materials, undefined);
    }
  });

  await runTest(9, 'Unpublished material rejection leaks zero fileKey, storage path, lectureTitle, or signed URL', async () => {
    setSession(USERS.enrolledStudent);
    for (const id of ['mat-draft-paid', 'mat-draft-demo', 'mat-draft-free']) {
      const res = await getMaterialView(makeReq(), { params: { id } });
      assert.strictEqual(res.status, 403);
      assertNoLeakage(res.body);
      assert.strictEqual(res.body.material, undefined);
    }
  });

  await runTest(10, 'Unauthorized, unpublished, and nonexistent IDs return identical 403 status/body for non-SUPER_ADMIN', async () => {
    setSession(USERS.enrolledStudent);
    const missingLec = await getLecture(makeReq(), { params: { id: '00000000-0000-0000-0000-000000000000' } });
    const draftLec = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    setSession(USERS.unentitledStudent);
    const unentitledLec = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });

    assert.strictEqual(missingLec.status, 403);
    assert.deepStrictEqual(missingLec.body, draftLec.body);
    assert.deepStrictEqual(draftLec.body, unentitledLec.body);

    setSession(USERS.enrolledStudent);
    const missingMat = await getMaterialView(makeReq(), { params: { id: '00000000-0000-0000-0000-000000000000' } });
    const draftMat = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
    setSession(USERS.unentitledStudent);
    const unentitledMat = await getMaterialView(makeReq(), { params: { id: 'mat-pub-paid' } });

    assert.strictEqual(missingMat.status, 403);
    assert.deepStrictEqual(missingMat.body, draftMat.body);
    assert.deepStrictEqual(draftMat.body, unentitledMat.body);

    setSession(USERS.enrolledStudent);
    const missingProg = await postProgress(makeReq('http://localhost:3000/api/lms/progress', { lectureId: '00000000-0000-0000-0000-000000000000', lastPositionSec: 10 }));
    const draftProg = await postProgress(makeReq('http://localhost:3000/api/lms/progress', { lectureId: 'lec-draft-paid', lastPositionSec: 10 }));
    assert.strictEqual(missingProg.status, 403);
    assert.deepStrictEqual(missingProg.body, draftProg.body);

    setSession(USERS.superAdmin);
    const superMissingLec = await getLecture(makeReq(), { params: { id: '00000000-0000-0000-0000-000000000000' } });
    assert.strictEqual(superMissingLec.status, 404);
  });

  // ---- POSITIVE TESTS (11-17) ----
  await runTest(11, 'Enrolled student accesses published paid lecture -> 200', async () => {
    setSession(USERS.enrolledStudent);
    const res = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.lecture.id, 'lec-pub-paid');
    assert.strictEqual(res.body.lecture.videoId, 'yt-pub-paid-1001');
  });

  await runTest(12, 'Enrolled student accesses material of published paid lecture -> 200', async () => {
    setSession(USERS.enrolledStudent);
    const res = await getMaterialView(makeReq(), { params: { id: 'mat-pub-paid' } });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.material.id, 'mat-pub-paid');
    assert.strictEqual(res.body.material.lectureId, 'lec-pub-paid');
  });

  await runTest(13, 'Unentitled student accesses published demo lecture & material -> 200', async () => {
    setSession(USERS.unentitledStudent);
    const lecRes = await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } });
    assert.strictEqual(lecRes.status, 200);
    assert.strictEqual(lecRes.body.lecture.videoId, 'yt-pub-demo-2001');

    const matRes = await getMaterialView(makeReq(), { params: { id: 'mat-pub-demo' } });
    assert.strictEqual(matRes.status, 200);
    assert.strictEqual(matRes.body.material.id, 'mat-pub-demo');
  });

  await runTest(14, 'Unentitled student accesses published free-learning lecture & material -> 200', async () => {
    setSession(USERS.unentitledStudent);
    const lecRes = await getLecture(makeReq(), { params: { id: 'lec-pub-free' } });
    assert.strictEqual(lecRes.status, 200);
    assert.strictEqual(lecRes.body.lecture.videoId, 'yt-pub-free-3001');

    const matRes = await getMaterialView(makeReq(), { params: { id: 'mat-pub-free' } });
    assert.strictEqual(matRes.status, 200);
    assert.strictEqual(matRes.body.material.id, 'mat-pub-free');
  });

  await runTest(15, 'SUPER_ADMIN retains access to draft lectures & materials -> 200', async () => {
    setSession(USERS.superAdmin);
    const lecRes = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    assert.strictEqual(lecRes.status, 200);
    assert.strictEqual(lecRes.body.lecture.videoId, CANARY_SECRETS.draftPaidVideoId);

    const matRes = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
    assert.strictEqual(matRes.status, 200);
    assert.strictEqual(matRes.body.material.id, 'mat-draft-paid');
  });

  await runTest(16, 'Assigned BATCH_ADMIN retains access to assigned draft lectures & materials; unassigned denied', async () => {
    setSession(USERS.assignedBatchAdmin);
    const lecRes = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    assert.strictEqual(lecRes.status, 200);
    assert.strictEqual(lecRes.body.lecture.id, 'lec-draft-paid');

    const matRes = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
    assert.strictEqual(matRes.status, 200);
    assert.strictEqual(matRes.body.material.id, 'mat-draft-paid');

    setSession(USERS.unassignedBatchAdmin);
    const deniedLec = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    assert.strictEqual(deniedLec.status, 403);
    const deniedMat = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
    assert.strictEqual(deniedMat.status, 403);
  });

  await runTest(17, 'POST /api/lms/progress allows published entitled lecture (200) and rejects draft lecture (403)', async () => {
    setSession(USERS.enrolledStudent);
    const okRes = await postProgress(makeReq('http://localhost:3000/api/lms/progress', { lectureId: 'lec-pub-paid', lastPositionSec: 120 }));
    assert.strictEqual(okRes.status, 200);

    for (const draftId of ['lec-draft-paid', 'lec-draft-demo', 'lec-draft-free']) {
      const deniedRes = await postProgress(makeReq('http://localhost:3000/api/lms/progress', { lectureId: draftId, lastPositionSec: 60 }));
      assert.strictEqual(deniedRes.status, 403);
    }
  });

  // ---- REGRESSION TESTS (18-20) ----
  await runTest(18, 'D.5 cross-batch & certificate isolation remains intact', async () => {
    setSession(USERS.unassignedBatchAdmin);
    const batchDenied = await getBatch(makeReq(), { params: { id: 'batch-a' } });
    assert.strictEqual(batchDenied.status, 403);

    const courseDenied = await getCourse(makeReq(), { params: { id: 'course-a' } });
    assert.strictEqual(courseDenied.status, 403);

    const lecDenied = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    assert.strictEqual(lecDenied.status, 403);

    const matDenied = await getMaterialView(makeReq(), { params: { id: 'mat-pub-paid' } });
    assert.strictEqual(matDenied.status, 403);

    setSession(USERS.unentitledStudent);
    const certDenied = await downloadCertificate(makeReq(), { params: { id: 'cert-stu-1' } });
    assert.strictEqual(certDenied.status, 403);
  });

  await runTest(19, 'D.7A public batches route excludes admin emails, phones, and private fields', async () => {
    mockCookiesState.token = null;
    const pubRes = await getPublicBatches(makeReq('http://localhost:3000/api/public/batches'));
    assert.strictEqual(pubRes.status, 200);
    const json = JSON.stringify(pubRes.body);
    assert(!json.includes(CANARY_SECRETS.adminEmail), 'public batches must not leak admin email');
    assert(!json.includes(CANARY_SECRETS.adminPhone), 'public batches must not leak admin phone');
  });

  await runTest(20, 'Unverified 2FA, stale tokenVersion, and mustChangePassword sessions rejected (401)', async () => {
    setSession(USERS.superAdmin, { twoFactorVerified: false });
    const unverifiedRes = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    assert.strictEqual(unverifiedRes.status, 401);

    setSession(USERS.enrolledStudent, { tokenVersion: 99 });
    const staleRes = await getMaterialView(makeReq(), { params: { id: 'mat-pub-paid' } });
    assert.strictEqual(staleRes.status, 401);

    setSession(USERS.mustChangeAdmin, { mustChangePassword: true });
    const mcpRes = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    assert.strictEqual(mcpRes.status, 401);
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  console.log(`\nPhase D.7B Test Summary: ${passed}/${results.length} passed`);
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
