/**
 * Security & Regression Test Suite — Phase D.7D
 * Fail-Closed Publication Authorization & Course SSR Protection
 *
 * Compiles the real TypeScript auth/RBAC, EntitlementService, API route handlers,
 * and `src/app/courses/[slug]/page.tsx` Server Component into a temporary directory
 * and runs all 27 required assertions against an isolated in-memory Prisma store.
 *
 * NOTE: This suite uses an in-memory mocked Prisma store (zero live DB writes).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const Module = require('module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const repoRoot = path.resolve(__dirname, '..');
process.env.NODE_ENV = 'test';
process.env.NEXTAUTH_SECRET = 'isolated_phase_d7d_jwt_secret_minimum_32_bytes';

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d7d-tests-'));

function transpileFile(relPath, outName, isJsx = false) {
  const srcPath = path.join(repoRoot, relPath);
  const src = fs.readFileSync(srcPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: isJsx ? ts.JsxEmit.ReactJSX : ts.JsxEmit.Preserve,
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
  batchRoute: transpileFile('src/app/api/lms/batch/[id]/route.ts', 'batchRoute.js'),
  courseRoute: transpileFile('src/app/api/lms/course/[id]/route.ts', 'courseRoute.js'),
  publicBatchesRoute: transpileFile('src/app/api/public/batches/route.ts', 'publicBatchesRoute.js'),
  courseSlugPage: transpileFile('src/app/courses/[slug]/page.tsx', 'courseSlugPage.js', true),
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

const mockNotFoundError = () =>
  Object.assign(new Error('NEXT_NOT_FOUND'), { digest: 'NEXT_NOT_FOUND' });

const mockNextNavigation = {
  notFound() {
    throw mockNotFoundError();
  },
};

const mockLink = ({ href, children, ...rest }) =>
  React.createElement('a', { href, ...rest }, children);

// Track props passed into client components by courses/[slug]/page.tsx
let capturedClientProps = [];
const StubComponent = (name) => (props) => {
  capturedClientProps.push({ component: name, props });
  return React.createElement('div', { 'data-stub': name });
};

// Synthetic fixtures (strictly non-production)
const CANARIES = {
  draftCourseTitle: 'CANARY_UNPUBLISHED_COURSE_TITLE',
  draftPaidTitle: 'CANARY_DRAFT_PAID_LECTURE_TITLE',
  draftPaidDurationSec: 4440, // 74m
  draftDemoId: 'lec-course-draft-demo-9999',
  draftDemoTitle: 'CANARY_DRAFT_DEMO_LECTURE_TITLE',
  draftDemoDurationSec: 2220, // 37m
  draftFreeTitle: 'CANARY_DRAFT_FREE_LECTURE_TITLE',
  pubPaidVideoId: 'CANARY_PRIVATE_VIDEO_ID_PUB_111',
  draftPaidVideoId: 'CANARY_PRIVATE_VIDEO_ID_DRAFT_222',
  draftMaterialKey: 's3://private-canary-bucket/drafts/secret-notes.pdf',
  pubMaterialKey: 's3://private-canary-bucket/published/paid-notes.pdf',
  reviewerEmail: 'canary.reviewer@example.invalid',
  reviewerHash: '$2b$12$SyntheticCanaryHashValue99999999999999999999999999',
  adminEmail: 'batcha.admin@example.invalid',
  adminPhone: '+91-9999999999',
};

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
  },
  superAdmin: {
    id: 'super-admin-1',
    name: 'Super Admin',
    email: 'super.admin@example.invalid',
    role: 'SUPER_ADMIN',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
  },
  batchAdminA: {
    id: 'batch-admin-a',
    name: 'Batch A Admin',
    email: CANARIES.adminEmail,
    role: 'BATCH_ADMIN',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
  },
  batchAdminB: {
    id: 'batch-admin-b',
    name: 'Batch B Admin',
    email: 'batchb.admin@example.invalid',
    role: 'BATCH_ADMIN',
    isActive: true,
    deletedAt: null,
    tokenVersion: 1,
    mustChangePassword: false,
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
  },
};

// Mutable in-memory assignment state for stateful revocation test (#27)
let activeBatchAssignments = [
  { batchId: 'batch-a', userId: 'batch-admin-a' },
  { batchId: 'batch-b', userId: 'batch-admin-b' },
];

const SUBJECTS = {
  'sub-a-only': {
    id: 'sub-a-only',
    title: 'Physics Batch A',
    order: 1,
    batchId: 'batch-a',
    courseId: null,
    batch: { id: 'batch-a', name: 'Batch A', slug: 'batch-a' },
    course: null,
    teacherAssignments: [{ adminProfile: { userId: 'batch-admin-a' } }],
  },
  'sub-a-teacher-b-only': {
    id: 'sub-a-teacher-b-only',
    title: 'Chemistry Teacher B Only',
    order: 2,
    batchId: 'batch-a',
    courseId: null,
    batch: { id: 'batch-a', name: 'Batch A', slug: 'batch-a' },
    course: null,
    teacherAssignments: [{ adminProfile: { userId: 'batch-admin-b' } }],
  },
  'sub-b': {
    id: 'sub-b',
    title: 'Biology Batch B',
    order: 1,
    batchId: 'batch-b',
    courseId: null,
    batch: { id: 'batch-b', name: 'Batch B', slug: 'batch-b' },
    course: null,
    teacherAssignments: [],
  },
  'sub-standalone-course': {
    id: 'sub-standalone-course',
    title: 'Standalone Course Module',
    order: 1,
    batchId: null,
    courseId: 'course-pub',
    batch: null,
    course: { id: 'course-pub', title: 'Published Master Course', slug: 'published-master-course' },
    teacherAssignments: [],
  },
};

function makeTopic(id, title, subjectKey, lecturesList) {
  const subject = SUBJECTS[subjectKey];
  return {
    id,
    title,
    order: 1,
    chapterId: `chap-${id}`,
    chapter: {
      id: `chap-${id}`,
      title: `Chapter ${title}`,
      subjectId: subject.id,
      subject,
    },
    lectures: lecturesList,
  };
}

const LECTURES = {
  'lec-pub-paid': {
    id: 'lec-pub-paid',
    title: 'Published Paid Lecture',
    order: 1,
    videoProvider: 'YOUTUBE',
    videoId: CANARIES.pubPaidVideoId,
    durationSec: 1200,
    isDemo: false,
    isFreeLearning: false,
    isPublished: true,
    topicId: 'top-a',
    topic: null,
    materials: [
      { id: 'mat-pub-paid', title: 'Published Paid Notes', fileSizeMb: 2.4, fileKey: CANARIES.pubMaterialKey },
    ],
  },
  'lec-draft-paid': {
    id: 'lec-draft-paid',
    title: CANARIES.draftPaidTitle,
    order: 2,
    videoProvider: 'YOUTUBE',
    videoId: CANARIES.draftPaidVideoId,
    durationSec: CANARIES.draftPaidDurationSec,
    isDemo: false,
    isFreeLearning: false,
    isPublished: false,
    topicId: 'top-a',
    topic: null,
    materials: [
      { id: 'mat-draft-paid', title: 'Draft Paid Notes', fileSizeMb: 3.0, fileKey: CANARIES.draftMaterialKey },
    ],
  },
  'lec-draft-demo-b': {
    id: 'lec-draft-demo-b',
    title: CANARIES.draftDemoTitle,
    order: 1,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-draft-demo-b',
    durationSec: 600,
    isDemo: true,
    isFreeLearning: false,
    isPublished: false,
    topicId: 'top-b',
    topic: null,
    materials: [],
  },
  'lec-draft-free-b': {
    id: 'lec-draft-free-b',
    title: CANARIES.draftFreeTitle,
    order: 2,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-draft-free-b',
    durationSec: 720,
    isDemo: false,
    isFreeLearning: true,
    isPublished: false,
    topicId: 'top-b',
    topic: null,
    materials: [],
  },
  'lec-draft-paid-b': {
    id: 'lec-draft-paid-b',
    title: 'Draft Paid Batch B',
    order: 3,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-draft-paid-b',
    durationSec: 900,
    isDemo: false,
    isFreeLearning: false,
    isPublished: false,
    topicId: 'top-b',
    topic: null,
    materials: [],
  },
  'lec-pub-demo-b': {
    id: 'lec-pub-demo-b',
    title: 'Published Demo Batch B',
    order: 4,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-pub-demo-b',
    durationSec: 600,
    isDemo: true,
    isFreeLearning: false,
    isPublished: true,
    topicId: 'top-b',
    topic: null,
    materials: [],
  },
  'lec-draft-a-teacher-b-only': {
    id: 'lec-draft-a-teacher-b-only',
    title: 'Draft Restricted Subject Teacher B Only',
    order: 1,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-draft-restr-b',
    durationSec: 800,
    isDemo: false,
    isFreeLearning: false,
    isPublished: false,
    topicId: 'top-a-b-only',
    topic: null,
    materials: [],
  },
  'lec-pub-demo': {
    id: 'lec-pub-demo',
    title: 'Published Demo Lecture',
    order: 3,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-pub-demo',
    durationSec: 600,
    isDemo: true,
    isFreeLearning: false,
    isPublished: true,
    topicId: 'top-a',
    topic: null,
    materials: [],
  },
  'lec-pub-free': {
    id: 'lec-pub-free',
    title: 'Published Free Learning Lecture',
    order: 1,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-pub-free',
    durationSec: 720,
    isDemo: false,
    isFreeLearning: true,
    isPublished: true,
    topicId: 'top-course',
    topic: null,
    materials: [],
  },
};

const TOPIC_A = makeTopic('top-a', 'Topic Batch A', 'sub-a-only', [
  LECTURES['lec-pub-paid'],
  LECTURES['lec-draft-paid'],
  LECTURES['lec-pub-demo'],
]);
const TOPIC_A_B_ONLY = makeTopic('top-a-b-only', 'Topic Teacher B Only', 'sub-a-teacher-b-only', [
  LECTURES['lec-draft-a-teacher-b-only'],
]);
const TOPIC_B = makeTopic('top-b', 'Topic Batch B', 'sub-b', [
  LECTURES['lec-draft-demo-b'],
  LECTURES['lec-draft-free-b'],
  LECTURES['lec-draft-paid-b'],
  LECTURES['lec-pub-demo-b'],
]);
const TOPIC_COURSE = makeTopic('top-course', 'Topic Standalone Course', 'sub-standalone-course', [
  LECTURES['lec-pub-free'],
]);

LECTURES['lec-pub-paid'].topic = TOPIC_A;
LECTURES['lec-draft-paid'].topic = TOPIC_A;
LECTURES['lec-pub-demo'].topic = TOPIC_A;
LECTURES['lec-draft-a-teacher-b-only'].topic = TOPIC_A_B_ONLY;
LECTURES['lec-draft-demo-b'].topic = TOPIC_B;
LECTURES['lec-draft-free-b'].topic = TOPIC_B;
LECTURES['lec-draft-paid-b'].topic = TOPIC_B;
LECTURES['lec-pub-demo-b'].topic = TOPIC_B;
LECTURES['lec-pub-free'].topic = TOPIC_COURSE;

const MATERIALS = {
  'mat-pub-paid': {
    id: 'mat-pub-paid',
    title: 'Published Paid Notes',
    fileSizeMb: 2.4,
    fileKey: CANARIES.pubMaterialKey,
    lectureId: 'lec-pub-paid',
    lecture: LECTURES['lec-pub-paid'],
  },
  'mat-draft-paid': {
    id: 'mat-draft-paid',
    title: 'Draft Paid Notes',
    fileSizeMb: 3.0,
    fileKey: CANARIES.draftMaterialKey,
    lectureId: 'lec-draft-paid',
    lecture: LECTURES['lec-draft-paid'],
  },
};

// Full raw course records (including unpublished lectures + sensitive fields)
// so tests prove Prisma query filtering + select projection exclude them.
const COURSES_BY_SLUG = {
  'published-master-course': {
    id: 'course-pub',
    title: 'Published Master Course',
    slug: 'published-master-course',
    description: 'Comprehensive published curriculum.',
    isPublished: true,
    deletedAt: null,
    basePrice: 12000,
    discountedPrice: 9500,
    validityType: 'YEAR_1',
    learningOutcomes: ['Master Problem Solving', 'Master Mechanics'],
    category: { id: 'cat-1', name: 'Engineering', slug: 'engineering' },
    subjects: [
      {
        id: 'c-sub-1',
        title: 'Core Physics',
        order: 1,
        chapters: [
          {
            id: 'c-chap-1',
            title: 'Motion & Forces',
            order: 1,
            topics: [
              {
                id: 'c-top-1',
                title: 'Kinematics Basics',
                order: 1,
                lectures: [
                  {
                    id: 'lec-course-pub-second',
                    title: 'Published Second Lecture',
                    order: 2,
                    videoProvider: 'YOUTUBE',
                    videoId: CANARIES.pubPaidVideoId,
                    durationSec: 1800,
                    isDemo: false,
                    isFreeLearning: false,
                    isPublished: true,
                    materials: [{ id: 'cmat-1', title: 'Secret Key', fileKey: CANARIES.pubMaterialKey, fileSizeMb: 1.5 }],
                  },
                  {
                    id: 'lec-course-pub-first',
                    title: 'Published First Demo Lecture',
                    order: 1,
                    videoProvider: 'YOUTUBE',
                    videoId: 'CANARY_PUB_DEMO_VIDEO',
                    durationSec: 900,
                    isDemo: true,
                    isFreeLearning: false,
                    isPublished: true,
                    materials: [],
                  },
                  {
                    id: 'lec-course-draft-paid',
                    title: CANARIES.draftPaidTitle,
                    order: 3,
                    videoProvider: 'YOUTUBE',
                    videoId: CANARIES.draftPaidVideoId,
                    durationSec: CANARIES.draftPaidDurationSec,
                    isDemo: false,
                    isFreeLearning: false,
                    isPublished: false,
                    materials: [{ id: 'cmat-2', title: 'Draft Sheet', fileKey: CANARIES.draftMaterialKey, fileSizeMb: 2.0 }],
                  },
                  {
                    id: CANARIES.draftDemoId,
                    title: CANARIES.draftDemoTitle,
                    order: 4,
                    videoProvider: 'YOUTUBE',
                    videoId: 'CANARY_DRAFT_DEMO_VIDEO',
                    durationSec: CANARIES.draftDemoDurationSec,
                    isDemo: true,
                    isFreeLearning: false,
                    isPublished: false,
                    materials: [],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    reviews: [
      {
        id: 'rev-1',
        rating: 5,
        reviewText: 'Great structured course.',
        isPublished: true,
        user: {
          id: 'rev-u-1',
          name: 'Verified Learner',
          email: CANARIES.reviewerEmail,
          passwordHash: CANARIES.reviewerHash,
        },
      },
    ],
  },
  'unpublished-secret-course': {
    id: 'course-draft',
    title: CANARIES.draftCourseTitle,
    slug: 'unpublished-secret-course',
    description: 'Internal unpublished course',
    isPublished: false,
    deletedAt: null,
    basePrice: 15000,
    discountedPrice: null,
    validityType: 'YEAR_1',
    learningOutcomes: ['Internal Outcome'],
    category: { id: 'cat-1', name: 'Engineering', slug: 'engineering' },
    subjects: [],
    reviews: [],
  },
};

function applyPrismaQuery(data, spec) {
  if (data === null || data === undefined) return data;
  if (!spec || spec === true) return data;
  let result = data;
  if (Array.isArray(result)) {
    let filtered = result;
    if (spec.where) {
      filtered = filtered.filter((item) => {
        for (const [wk, wv] of Object.entries(spec.where)) {
          if (item[wk] !== wv) return false;
        }
        return true;
      });
    }
    if (spec.orderBy?.order === 'asc') {
      filtered = [...filtered].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    if (typeof spec.take === 'number') {
      filtered = filtered.slice(0, spec.take);
    }
    if (spec.select) {
      return filtered.map((item) => applyPrismaQuery(item, { select: spec.select }));
    }
    return filtered;
  }
  if (typeof result === 'object' && spec.select) {
    const out = {};
    for (const [k, sub] of Object.entries(spec.select)) {
      if (!sub) continue;
      if (sub === true) {
        out[k] = result[k];
      } else {
        out[k] = applyPrismaQuery(result[k], sub);
      }
    }
    return out;
  }
  return result;
}

let capturedCourseQueries = [];

const mockPrisma = {
  user: {
    async findUnique({ where }) {
      return Object.values(USERS).find((u) => u.id === where.id || u.email === where.email) || null;
    },
  },
  adminBatchAssignment: {
    async findFirst({ where }) {
      const uid = where?.adminProfile?.userId;
      const bid = where?.batchId;
      const found = activeBatchAssignments.find((a) => a.userId === uid && a.batchId === bid);
      return found ? { id: `${uid}:${bid}`, batchId: bid } : null;
    },
  },
  subject: {
    async findUnique({ where }) {
      const s = SUBJECTS[where.id];
      return s || null;
    },
    async findMany({ where }) {
      let rows = Object.values(SUBJECTS);
      if (where?.courseId) rows = rows.filter((s) => s.courseId === where.courseId);
      if (typeof where?.batchId === 'string') rows = rows.filter((s) => s.batchId === where.batchId);
      if (where?.batch?.adminAssignments?.some?.adminProfile?.userId) {
        const uid = where.batch.adminAssignments.some.adminProfile.userId;
        const allowed = new Set(activeBatchAssignments.filter((a) => a.userId === uid).map((a) => a.batchId));
        rows = rows.filter((s) => s.batchId && allowed.has(s.batchId));
      }
      return rows;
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
          category: { name: 'JEE' },
          announcements: [],
          subjects: [
            { ...SUBJECTS['sub-a-only'], chapters: [] },
            { ...SUBJECTS['sub-a-teacher-b-only'], chapters: [] },
          ],
        };
      }
      return null;
    },
    async findMany({ select }) {
      const row = {
        id: 'batch-a',
        name: 'Batch A',
        slug: 'batch-a',
        description: 'Public batch',
        targetExam: 'JEE',
        categoryId: 'cat-1',
        isPublished: true,
        basePrice: 10000,
        discountedPrice: 8000,
        validityType: 'YEAR_1',
        customDays: null,
        startDate: new Date('2026-11-15T00:00:00Z'),
        endDate: new Date('2027-11-15T00:00:00Z'),
        createdAt: new Date('2026-11-01T00:00:00Z'),
        category: { id: 'cat-1', name: 'JEE', slug: 'jee' },
        adminAssignments: [
          {
            id: 'assign-1',
            adminProfile: {
              designation: 'Lead',
              phone: CANARIES.adminPhone,
              user: { name: 'Batch A Admin', email: CANARIES.adminEmail },
            },
          },
        ],
        subjects: [{ id: 'sub-a-only', name: 'Physics', description: 'Physics', orderIndex: 1, _count: { lectures: 1 } }],
      };
      return [applyPrismaQuery(row, { select })];
    },
  },
  course: {
    async findUnique(args) {
      capturedCourseQueries.push(args);
      const raw = COURSES_BY_SLUG[args.where.slug] || COURSES_BY_SLUG['published-master-course'];
      if (args.where.id === 'course-pub') {
        return {
          id: 'course-pub',
          title: 'Published Master Course',
          category: { name: 'Engineering' },
          subjects: [{ ...SUBJECTS['sub-standalone-course'], chapters: [] }],
        };
      }
      if (!COURSES_BY_SLUG[args.where.slug]) return null;
      return args.select ? applyPrismaQuery(raw, { select: args.select }) : raw;
    },
  },
  fAQ: {
    async findMany() {
      return [{ id: 'faq-1', category: 'General', question: 'Refund?', answer: '14 days', order: 1, batchId: null }];
    },
  },
  entitlement: {
    async findFirst({ where }) {
      if (where?.userId === 'stu-enrolled-1' && (where?.batchId === 'batch-a' || where?.courseId === 'course-pub')) {
        return {
          id: 'ent-1',
          userId: 'stu-enrolled-1',
          isActive: true,
          expiresAt: new Date(Date.now() + 86400000 * 30),
        };
      }
      return null;
    },
  },
  lecture: {
    async findUnique({ where }) {
      return LECTURES[where.id] || null;
    },
    async findMany() {
      return [];
    },
  },
  material: {
    async findUnique({ where }) {
      return MATERIALS[where.id] || null;
    },
  },
  lectureProgress: {
    async findUnique() {
      return null;
    },
    async findMany() {
      return [];
    },
  },
};

// Module loader hook
const repoRequire = Module.createRequire(path.join(repoRoot, 'package.json'));
const builtinSet = new Set(Module.builtinModules);
const originalLoad = Module._load;

Module._load = function patchedLoad(request, parent, isMain) {
  if (request === 'next/server') return mockNextServer;
  if (request === 'next/headers') return mockNextHeaders;
  if (request === 'next/navigation') return mockNextNavigation;
  if (request === 'next/link') return { __esModule: true, default: mockLink };
  if (request === '@/lib/prisma') return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/rbac') return require(compiled.rbac);
  if (request === '@/lib/services/entitlementService') return require(compiled.entitlementService);
  if (request === '@/components/layout/Navbar') return { __esModule: true, default: StubComponent('Navbar') };
  if (request === '@/components/layout/Footer') return { __esModule: true, default: StubComponent('Footer') };
  if (request === '@/components/layout/FloatingWhatsApp') return { __esModule: true, default: StubComponent('FloatingWhatsApp') };
  if (request === '@/components/public/GeneralFaqs') return { __esModule: true, default: StubComponent('GeneralFaqs') };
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
const { EntitlementService } = require(compiled.entitlementService);
const { GET: getLecture } = require(compiled.lectureRoute);
const { GET: getMaterialView } = require(compiled.materialViewRoute);
const { GET: getBatch } = require(compiled.batchRoute);
const { GET: getCourse } = require(compiled.courseRoute);
const { GET: getPublicBatches } = require(compiled.publicBatchesRoute);
const CourseDetailPage = require(compiled.courseSlugPage).default;

function setSession(user, overrides = {}) {
  mockCookiesState.token = signSessionToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    tokenVersion: overrides.tokenVersion ?? user.tokenVersion,
    twoFactorVerified: overrides.twoFactorVerified ?? true,
    mustChangePassword: overrides.mustChangePassword ?? user.mustChangePassword,
  });
}

function makeReq(url = 'http://localhost:3000/api/test') {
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
  };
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
  // ---- AUTHORIZATION TESTS (1-15) ----
  await runTest(1, 'STUDENT with isPublished: false denied for paid lectures', async () => {
    const svc = await EntitlementService.checkLectureAccess('stu-enrolled-1', 'STUDENT', {
      isDemo: false,
      isFreeLearning: false,
      isPublished: false,
      subjectId: 'sub-a-only',
      batchId: 'batch-a',
    });
    assert.deepStrictEqual(svc, { hasAccess: false, isPublic: false });
    setSession(USERS.enrolledStudent);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    assert.strictEqual(res.status, 403);
  });

  await runTest(2, 'STUDENT with isPublished: false denied for demo lectures', async () => {
    const svc = await EntitlementService.checkLectureAccess('stu-enrolled-1', 'STUDENT', {
      isDemo: true,
      isFreeLearning: false,
      isPublished: false,
      batchId: 'batch-a',
    });
    assert.deepStrictEqual(svc, { hasAccess: false, isPublic: false });
  });

  await runTest(3, 'STUDENT with isPublished: false denied for free-learning lectures', async () => {
    const svc = await EntitlementService.checkLectureAccess('stu-enrolled-1', 'STUDENT', {
      isDemo: false,
      isFreeLearning: true,
      isPublished: false,
      courseId: 'course-pub',
    });
    assert.deepStrictEqual(svc, { hasAccess: false, isPublic: false });
  });

  await runTest(4, 'STUDENT with isPublished: true and valid paid entitlement allowed', async () => {
    const svc = await EntitlementService.checkLectureAccess('stu-enrolled-1', 'STUDENT', {
      isDemo: false,
      isFreeLearning: false,
      isPublished: true,
      batchId: 'batch-a',
    });
    assert.deepStrictEqual(svc, { hasAccess: true, isPublic: false });
    setSession(USERS.enrolledStudent);
    const res = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    assert.strictEqual(res.status, 200);
  });

  await runTest(5, 'STUDENT with isPublished: true and permitted demo access retains access', async () => {
    const svc = await EntitlementService.checkLectureAccess('stu-unentitled-2', 'STUDENT', {
      isDemo: true,
      isFreeLearning: false,
      isPublished: true,
      batchId: 'batch-a',
    });
    assert.deepStrictEqual(svc, { hasAccess: true, isPublic: true });
    setSession(USERS.unentitledStudent);
    const res = await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } });
    assert.strictEqual(res.status, 200);
  });

  await runTest(6, 'STUDENT with isPublished: true and permitted free-learning access retains access', async () => {
    const svc = await EntitlementService.checkLectureAccess('stu-unentitled-2', 'STUDENT', {
      isDemo: false,
      isFreeLearning: true,
      isPublished: true,
      courseId: 'course-pub',
    });
    assert.deepStrictEqual(svc, { hasAccess: true, isPublic: true });
    setSession(USERS.unentitledStudent);
    const res = await getLecture(makeReq(), { params: { id: 'lec-pub-free' } });
    assert.strictEqual(res.status, 200);
  });

  await runTest(7, 'Direct invocation with omitted isPublished denies STUDENT access at runtime', async () => {
    const paidOmitted = await EntitlementService.checkLectureAccess('stu-enrolled-1', 'STUDENT', {
      isDemo: false,
      isFreeLearning: false,
      batchId: 'batch-a',
    });
    const demoOmitted = await EntitlementService.checkLectureAccess('stu-enrolled-1', 'STUDENT', {
      isDemo: true,
      isFreeLearning: false,
      batchId: 'batch-a',
    });
    const freeOmitted = await EntitlementService.checkLectureAccess('stu-unentitled-2', 'STUDENT', {
      isDemo: false,
      isFreeLearning: true,
      courseId: 'course-pub',
    });
    assert.deepStrictEqual(paidOmitted, { hasAccess: false, isPublic: false });
    assert.deepStrictEqual(demoOmitted, { hasAccess: false, isPublic: false });
    assert.deepStrictEqual(freeOmitted, { hasAccess: false, isPublic: false });
  });

  await runTest(8, 'Direct invocation with isPublished: undefined denies STUDENT access', async () => {
    const res = await EntitlementService.checkLectureAccess('stu-enrolled-1', 'STUDENT', {
      isDemo: true,
      isFreeLearning: true,
      isPublished: undefined,
      batchId: 'batch-a',
    });
    assert.deepStrictEqual(res, { hasAccess: false, isPublic: false });
  });

  await runTest(9, 'Unassigned BATCH_ADMIN cannot access unpublished demo lecture in another batch', async () => {
    const svc = await EntitlementService.checkLectureAccess('batch-admin-a', 'BATCH_ADMIN', {
      isDemo: true,
      isFreeLearning: false,
      isPublished: false,
      subjectId: 'sub-b',
      batchId: 'batch-b',
    });
    assert.deepStrictEqual(svc, { hasAccess: false, isPublic: false });
    setSession(USERS.batchAdminA);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-demo-b' } });
    assert.strictEqual(res.status, 403);
  });

  await runTest(10, 'Unassigned BATCH_ADMIN cannot access unpublished free-learning lecture in another batch', async () => {
    const svc = await EntitlementService.checkLectureAccess('batch-admin-a', 'BATCH_ADMIN', {
      isDemo: false,
      isFreeLearning: true,
      isPublished: false,
      subjectId: 'sub-b',
      batchId: 'batch-b',
    });
    assert.deepStrictEqual(svc, { hasAccess: false, isPublic: false });
    setSession(USERS.batchAdminA);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-free-b' } });
    assert.strictEqual(res.status, 403);
  });

  await runTest(11, 'Unassigned BATCH_ADMIN cannot access unpublished paid lecture in another batch', async () => {
    const svc = await EntitlementService.checkLectureAccess('batch-admin-a', 'BATCH_ADMIN', {
      isDemo: false,
      isFreeLearning: false,
      isPublished: false,
      subjectId: 'sub-b',
      batchId: 'batch-b',
    });
    assert.deepStrictEqual(svc, { hasAccess: false, isPublic: false });
    setSession(USERS.batchAdminA);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-paid-b' } });
    assert.strictEqual(res.status, 403);
  });

  await runTest(12, 'Assigned BATCH_ADMIN retains legitimate unpublished draft-preview access', async () => {
    const svc = await EntitlementService.checkLectureAccess('batch-admin-a', 'BATCH_ADMIN', {
      isDemo: false,
      isFreeLearning: false,
      isPublished: false,
      subjectId: 'sub-a-only',
      batchId: 'batch-a',
    });
    assert.deepStrictEqual(svc, { hasAccess: true, isPublic: false });
    setSession(USERS.batchAdminA);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    assert.strictEqual(res.status, 200);
  });

  await runTest(13, 'SUPER_ADMIN retains legitimate unpublished draft-preview access', async () => {
    const svc = await EntitlementService.checkLectureAccess('super-admin-1', 'SUPER_ADMIN', {
      isDemo: false,
      isFreeLearning: false,
      isPublished: false,
      subjectId: 'sub-b',
      batchId: 'batch-b',
    });
    assert.deepStrictEqual(svc, { hasAccess: true, isPublic: false });
    setSession(USERS.superAdmin);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-paid-b' } });
    assert.strictEqual(res.status, 200);
  });

  // Updated per Phase D.7F Owner Decision (Policy B): BATCH_ADMIN requires assigned scope even for published demos
  await runTest(14, 'Published public-content behavior for BATCH_ADMIN enforces Policy B assigned scope', async () => {
    const deniedSvc = await EntitlementService.checkLectureAccess('batch-admin-a', 'BATCH_ADMIN', {
      isDemo: true,
      isFreeLearning: false,
      isPublished: true,
      subjectId: 'sub-b',
      batchId: 'batch-b',
    });
    assert.deepStrictEqual(deniedSvc, { hasAccess: false, isPublic: false });
    setSession(USERS.batchAdminA);
    const deniedRes = await getLecture(makeReq(), { params: { id: 'lec-pub-demo-b' } });
    assert.strictEqual(deniedRes.status, 403);

    const allowedRes = await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } });
    assert.strictEqual(allowedRes.status, 200);
  });

  await runTest(15, 'Existing D.5 cross-batch and subject-teacher restrictions remain intact', async () => {
    setSession(USERS.batchAdminA);
    const restrictedSubj = await getLecture(makeReq(), { params: { id: 'lec-draft-a-teacher-b-only' } });
    assert.strictEqual(restrictedSubj.status, 403);
    const standalone = await getCourse(makeReq(), { params: { id: 'course-pub' } });
    assert.strictEqual(standalone.status, 403);
  });

  // ---- COURSE SSR TESTS (16-22) ----
  await runTest(16, 'Unpublished course slug returns not-found behavior', async () => {
    await assert.rejects(
      async () => CourseDetailPage({ params: { slug: 'unpublished-secret-course' } }),
      (err) => err && err.digest === 'NEXT_NOT_FOUND'
    );
  });

  let publishedHtml = '';
  await runTest(17, 'Published course renders published lectures', async () => {
    capturedCourseQueries = [];
    capturedClientProps = [];
    const el = await CourseDetailPage({ params: { slug: 'published-master-course' } });
    publishedHtml = renderToStaticMarkup(el);
    assert(publishedHtml.includes('Published First Demo Lecture'), 'published demo lecture title missing');
    assert(publishedHtml.includes('Published Second Lecture'), 'published lecture title missing');
  });

  await runTest(18, 'Published course excludes unpublished paid lecture titles', async () => {
    assert(!publishedHtml.includes(CANARIES.draftPaidTitle), 'unpublished paid lecture title leaked in SSR HTML');
  });

  await runTest(19, 'Published course excludes unpublished demo lecture titles and demo links', async () => {
    assert(!publishedHtml.includes(CANARIES.draftDemoTitle), 'unpublished demo lecture title leaked');
    assert(!publishedHtml.includes(`/player/demo/${CANARIES.draftDemoId}`), 'unpublished demo link leaked');
  });

  await runTest(20, 'Published course excludes unpublished IDs, durations, and syllabus entries via Prisma filter', async () => {
    assert(!publishedHtml.includes(CANARIES.draftDemoId), 'draft demo ID leaked');
    assert(!publishedHtml.includes('lec-course-draft-paid'), 'draft paid ID leaked');
    assert(!publishedHtml.includes(`${Math.round(CANARIES.draftPaidDurationSec / 60)}m`), 'draft duration leaked');
    assert(!publishedHtml.includes(`${Math.round(CANARIES.draftDemoDurationSec / 60)} minutes`), 'draft demo duration leaked');
    const q = capturedCourseQueries[capturedCourseQueries.length - 1];
    const lecSpec = q?.select?.subjects?.select?.chapters?.select?.topics?.select?.lectures;
    assert(lecSpec && lecSpec.where?.isPublished === true, 'Prisma query must filter lectures by isPublished: true');
  });

  await runTest(21, 'Public course SSR data excludes videoIds, fileKeys, materials, and reviewer PII', async () => {
    const serializedHtmlAndProps = publishedHtml + JSON.stringify(capturedClientProps);
    assert(!serializedHtmlAndProps.includes(CANARIES.pubPaidVideoId), 'published videoId leaked');
    assert(!serializedHtmlAndProps.includes(CANARIES.draftPaidVideoId), 'draft videoId leaked');
    assert(!serializedHtmlAndProps.includes(CANARIES.pubMaterialKey), 'published fileKey leaked');
    assert(!serializedHtmlAndProps.includes(CANARIES.draftMaterialKey), 'draft fileKey leaked');
    assert(!serializedHtmlAndProps.includes(CANARIES.reviewerEmail), 'reviewer email leaked');
    assert(!serializedHtmlAndProps.includes(CANARIES.reviewerHash), 'reviewer hash leaked');
    const q = capturedCourseQueries[capturedCourseQueries.length - 1];
    const lecSelect = q?.select?.subjects?.select?.chapters?.select?.topics?.select?.lectures?.select;
    assert(lecSelect && !lecSelect.videoId && !lecSelect.videoProvider && !lecSelect.materials, 'lecture select must omit videoId/videoProvider/materials');
    assert.strictEqual(capturedClientProps.length, 4, 'only Navbar, GeneralFaqs, FloatingWhatsApp, Footer should render');
    assert.strictEqual(capturedClientProps.some((c) => c.props && c.props.course), false, 'no raw course object passed to client');
  });

  await runTest(22, 'Existing published curriculum ordering and page functionality remain intact', async () => {
    const firstPos = publishedHtml.indexOf('Published First Demo Lecture');
    const secondPos = publishedHtml.indexOf('Published Second Lecture');
    assert(firstPos !== -1 && secondPos !== -1 && firstPos < secondPos, 'published lectures must preserve order: asc');
    assert(publishedHtml.includes('Verified Learner'), 'published review author name preserved');
    // Updated per Phase D.7F Owner Decision: course demo link targets /lms/lecture/[id]
    assert(publishedHtml.includes('/lms/lecture/lec-course-pub-first'), 'published demo preview link preserved');
  });

  // ---- REGRESSION & REVOCATION TESTS (23-27) ----
  await runTest(23, 'D.7B draft lecture/material protections and anti-enumeration remain intact', async () => {
    setSession(USERS.enrolledStudent);
    const matDraft = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
    const matMissing = await getMaterialView(makeReq(), { params: { id: 'missing-id' } });
    assert.strictEqual(matDraft.status, 403);
    assert.deepStrictEqual(matDraft.body, matMissing.body);
  });

  await runTest(24, 'D.7A public data sanitization remains intact', async () => {
    mockCookiesState.token = null;
    const pub = await getPublicBatches(makeReq('http://localhost:3000/api/public/batches'));
    assert.strictEqual(pub.status, 200);
    const raw = JSON.stringify(pub.body);
    assert(!raw.includes(CANARIES.adminEmail) && !raw.includes(CANARIES.adminPhone));
  });

  await runTest(25, 'D.5 cross-batch isolation remains intact', async () => {
    setSession(USERS.batchAdminB);
    const deniedBatchA = await getBatch(makeReq(), { params: { id: 'batch-a' } });
    assert.strictEqual(deniedBatchA.status, 403);
  });

  await runTest(26, 'Auth, 2FA, tokenVersion, and mustChangePassword restrictions remain intact', async () => {
    setSession(USERS.superAdmin, { twoFactorVerified: false });
    assert.strictEqual((await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } })).status, 401);
    setSession(USERS.enrolledStudent, { tokenVersion: 99 });
    assert.strictEqual((await getMaterialView(makeReq(), { params: { id: 'mat-pub-paid' } })).status, 401);
    setSession(USERS.mustChangeAdmin, { mustChangePassword: true });
    assert.strictEqual((await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } })).status, 401);
  });

  await runTest(27, 'Stateful mocked assignment revocation immediately blocks same BATCH_ADMIN token', async () => {
    setSession(USERS.batchAdminA);
    const preBatch = await getBatch(makeReq(), { params: { id: 'batch-a' } });
    const preDraftLec = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    const preDraftMat = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
    assert.strictEqual(preBatch.status, 200);
    assert.strictEqual(preDraftLec.status, 200);
    assert.strictEqual(preDraftMat.status, 200);

    // Revoke batch-a assignment in-memory without changing the JWT cookie
    const prevAssignments = [...activeBatchAssignments];
    activeBatchAssignments = activeBatchAssignments.filter(
      (a) => !(a.userId === 'batch-admin-a' && a.batchId === 'batch-a')
    );

    try {
      const postBatch = await getBatch(makeReq(), { params: { id: 'batch-a' } });
      const postDraftLec = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
      const postDraftMat = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
      assert.strictEqual(postBatch.status, 403, 'revoked BATCH_ADMIN token must immediately get 403 on batch');
      assert.strictEqual(postDraftLec.status, 403, 'revoked BATCH_ADMIN token must immediately get 403 on draft lecture');
      assert.strictEqual(postDraftMat.status, 403, 'revoked BATCH_ADMIN token must immediately get 403 on draft material');
    } finally {
      activeBatchAssignments = prevAssignments;
    }
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  console.log(`\nPhase D.7D Test Summary: ${passed}/${results.length} passed`);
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
