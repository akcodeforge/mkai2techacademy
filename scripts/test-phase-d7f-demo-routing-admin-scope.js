/**
 * Security & Regression Test Suite — Phase D.7F
 * Demo Playback Routing & Strict BATCH_ADMIN Scope (Policy B)
 *
 * Compiles the real TypeScript auth/session/RBAC, EntitlementService, LMS/public
 * API route handlers, `src/app/courses/[slug]/page.tsx`, `src/app/free-learning/page.tsx`,
 * and `src/app/lms/lecture/[id]/page.tsx` into a temporary directory and runs all 30
 * required tests against an isolated in-memory mocked Prisma store + hook dispatcher.
 *
 * NOTE: All assertions in this file use mocked Prisma & React/fetch adapters
 * (zero live DB writes; NOT live Neon DEV HTTP integration tests).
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
process.env.NEXTAUTH_SECRET = 'isolated_phase_d7f_jwt_secret_minimum_32_bytes';

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d7f-tests-'));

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
  redirects: transpileFile('src/lib/auth/redirects.ts', 'redirects.js'),
  entitlementService: transpileFile('src/lib/services/entitlementService.ts', 'entitlementService.js'),
  lectureRoute: transpileFile('src/app/api/lms/lecture/[id]/route.ts', 'lectureRoute.js'),
  materialViewRoute: transpileFile('src/app/api/lms/materials/[id]/view/route.ts', 'materialViewRoute.js'),
  progressRoute: transpileFile('src/app/api/lms/progress/route.ts', 'progressRoute.js'),
  batchRoute: transpileFile('src/app/api/lms/batch/[id]/route.ts', 'batchRoute.js'),
  courseRoute: transpileFile('src/app/api/lms/course/[id]/route.ts', 'courseRoute.js'),
  publicBatchesRoute: transpileFile('src/app/api/public/batches/route.ts', 'publicBatchesRoute.js'),
  courseSlugPage: transpileFile('src/app/courses/[slug]/page.tsx', 'courseSlugPage.js', true),
  freeLearningPage: transpileFile('src/app/free-learning/page.tsx', 'freeLearningPage.js', true),
  lecturePlayerPage: transpileFile('src/app/lms/lecture/[id]/page.tsx', 'lecturePlayerPage.js', true),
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

let currentRouterLectureId = 'lec-pub-demo';
const mockNextNavigation = {
  notFound() {
    throw Object.assign(new Error('NEXT_NOT_FOUND'), { digest: 'NEXT_NOT_FOUND' });
  },
  useParams() {
    return { id: currentRouterLectureId };
  },
  useSearchParams() {
    return new URLSearchParams();
  },
  useRouter() {
    return { push() {}, replace() {} };
  },
};

const mockLink = ({ href, children, ...rest }) =>
  React.createElement('a', { href, ...rest }, children);

let capturedClientProps = [];
const StubComponent = (name) => (props) => {
  capturedClientProps.push({ component: name, props });
  return React.createElement('div', { 'data-stub': name });
};

// Lightweight React hook dispatcher for executing LmsLecturePlayerPage state transitions in Node
let hookIndex = 0;
let hookSlots = [];
let pendingEffects = [];
let hookHarnessActive = false;

const reactProxy = new Proxy(React, {
  get(target, prop) {
    if (!hookHarnessActive) return target[prop];
    if (prop === 'useState') {
      return (initial) => {
        const idx = hookIndex++;
        if (!(idx in hookSlots)) {
          hookSlots[idx] = typeof initial === 'function' ? initial() : initial;
        }
        const setState = (updater) => {
          hookSlots[idx] = typeof updater === 'function' ? updater(hookSlots[idx]) : updater;
        };
        return [hookSlots[idx], setState];
      };
    }
    if (prop === 'useEffect') {
      return (effectFn) => {
        pendingEffects.push(effectFn);
      };
    }
    if (prop === 'useRef') {
      return (initial) => {
        const idx = hookIndex++;
        if (!(idx in hookSlots)) hookSlots[idx] = { current: initial };
        return hookSlots[idx];
      };
    }
    return target[prop];
  },
});

const CANARIES = {
  draftDemoId: 'lec-course-draft-demo-9999',
  draftDemoTitle: 'CANARY_DRAFT_DEMO_LECTURE_TITLE',
  draftPaidTitle: 'CANARY_DRAFT_PAID_LECTURE_TITLE',
  draftFreeTitle: 'CANARY_DRAFT_FREE_LECTURE_TITLE',
  pubPaidVideoId: 'CANARY_PUB_PAID_VID_111',
  pubDemoVideoId: 'CANARY_PUB_DEMO_VID_222',
  pubFreeVideoId: 'CANARY_PUB_FREE_VID_333',
  draftDemoVideoId: 'CANARY_DRAFT_DEMO_VID_444',
  draftFreeVideoId: 'CANARY_DRAFT_FREE_VID_555',
  draftPaidVideoId: 'CANARY_DRAFT_PAID_VID_666',
  pubMaterialKey: 's3://private-canary-bucket/published/notes.pdf',
  draftMaterialKey: 's3://private-canary-bucket/drafts/secret.pdf',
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
  'sub-course-free': {
    id: 'sub-course-free',
    title: 'Open Web Track',
    order: 1,
    batchId: null,
    courseId: 'course-pub',
    batch: null,
    course: { id: 'course-pub', title: 'Published Course', slug: 'published-course' },
    teacherAssignments: [],
  },
};

function makeTopic(id, title, subjectKey, list) {
  const subject = SUBJECTS[subjectKey];
  return {
    id,
    title,
    order: 1,
    chapterId: `chap-${id}`,
    chapter: { id: `chap-${id}`, title: `Chapter ${title}`, subjectId: subject.id, subject },
    lectures: list,
  };
}

const LECTURES = {
  'lec-pub-paid': {
    id: 'lec-pub-paid',
    title: 'Published Paid Batch A',
    order: 1,
    videoProvider: 'YOUTUBE',
    videoId: CANARIES.pubPaidVideoId,
    durationSec: 1200,
    isDemo: false,
    isFreeLearning: false,
    isPublished: true,
    topic: null,
    materials: [{ id: 'mat-pub-paid', title: 'Paid Notes', fileSizeMb: 2.0, fileKey: CANARIES.pubMaterialKey }],
  },
  'lec-draft-paid': {
    id: 'lec-draft-paid',
    title: CANARIES.draftPaidTitle,
    order: 2,
    videoProvider: 'YOUTUBE',
    videoId: CANARIES.draftPaidVideoId,
    durationSec: 1500,
    isDemo: false,
    isFreeLearning: false,
    isPublished: false,
    topic: null,
    materials: [{ id: 'mat-draft-paid', title: 'Draft Notes', fileSizeMb: 2.5, fileKey: CANARIES.draftMaterialKey }],
  },
  'lec-pub-demo': {
    id: 'lec-pub-demo',
    title: 'Published Demo Batch A',
    order: 3,
    videoProvider: 'YOUTUBE',
    videoId: CANARIES.pubDemoVideoId,
    durationSec: 600,
    isDemo: true,
    isFreeLearning: false,
    isPublished: true,
    topic: null,
    materials: [{ id: 'mat-pub-demo', title: 'Demo Notes', fileSizeMb: 1.0, fileKey: CANARIES.pubMaterialKey }],
  },
  'lec-draft-demo': {
    id: 'lec-draft-demo',
    title: CANARIES.draftDemoTitle,
    order: 4,
    videoProvider: 'YOUTUBE',
    videoId: CANARIES.draftDemoVideoId,
    durationSec: 600,
    isDemo: true,
    isFreeLearning: false,
    isPublished: false,
    topic: null,
    materials: [],
  },
  'lec-pub-demo-b': {
    id: 'lec-pub-demo-b',
    title: 'Published Demo Batch B',
    order: 1,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-pub-demo-b',
    durationSec: 600,
    isDemo: true,
    isFreeLearning: false,
    isPublished: true,
    topic: null,
    materials: [],
  },
  'lec-pub-free-b': {
    id: 'lec-pub-free-b',
    title: 'Published Free Learning Batch B',
    order: 2,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-pub-free-b',
    durationSec: 700,
    isDemo: false,
    isFreeLearning: true,
    isPublished: true,
    topic: null,
    materials: [],
  },
  'lec-pub-paid-b': {
    id: 'lec-pub-paid-b',
    title: 'Published Paid Batch B',
    order: 3,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-pub-paid-b',
    durationSec: 900,
    isDemo: false,
    isFreeLearning: false,
    isPublished: true,
    topic: null,
    materials: [],
  },
  'lec-draft-demo-b': {
    id: 'lec-draft-demo-b',
    title: 'Draft Demo Batch B',
    order: 4,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-draft-demo-b',
    durationSec: 600,
    isDemo: true,
    isFreeLearning: false,
    isPublished: false,
    topic: null,
    materials: [],
  },
  'lec-draft-free-b': {
    id: 'lec-draft-free-b',
    title: 'Draft Free Batch B',
    order: 5,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-draft-free-b',
    durationSec: 600,
    isDemo: false,
    isFreeLearning: true,
    isPublished: false,
    topic: null,
    materials: [],
  },
  'lec-pub-free': {
    id: 'lec-pub-free',
    title: 'Published Free Course Lecture',
    order: 1,
    videoProvider: 'YOUTUBE',
    videoId: CANARIES.pubFreeVideoId,
    durationSec: 720,
    isDemo: false,
    isFreeLearning: true,
    isPublished: true,
    topic: null,
    materials: [],
  },
  'lec-draft-free': {
    id: 'lec-draft-free',
    title: CANARIES.draftFreeTitle,
    order: 2,
    videoProvider: 'YOUTUBE',
    videoId: CANARIES.draftFreeVideoId,
    durationSec: 720,
    isDemo: false,
    isFreeLearning: true,
    isPublished: false,
    topic: null,
    materials: [],
  },
  'lec-a-teacher-b-only': {
    id: 'lec-a-teacher-b-only',
    title: 'Batch A Subject Teacher B Only',
    order: 1,
    videoProvider: 'YOUTUBE',
    videoId: 'yt-a-teacher-b',
    durationSec: 800,
    isDemo: false,
    isFreeLearning: false,
    isPublished: true,
    topic: null,
    materials: [],
  },
};

const TOPIC_A = makeTopic('top-a', 'Batch A Mechanics', 'sub-a-only', [
  LECTURES['lec-pub-paid'],
  LECTURES['lec-draft-paid'],
  LECTURES['lec-pub-demo'],
  LECTURES['lec-draft-demo'],
]);
const TOPIC_A_B_ONLY = makeTopic('top-a-b', 'Restricted Chemistry', 'sub-a-teacher-b-only', [
  LECTURES['lec-a-teacher-b-only'],
]);
const TOPIC_B = makeTopic('top-b', 'Batch B Biology', 'sub-b', [
  LECTURES['lec-pub-demo-b'],
  LECTURES['lec-pub-free-b'],
  LECTURES['lec-pub-paid-b'],
  LECTURES['lec-draft-demo-b'],
  LECTURES['lec-draft-free-b'],
]);
const TOPIC_COURSE = makeTopic('top-course', 'Course Foundations', 'sub-course-free', [
  LECTURES['lec-pub-free'],
  LECTURES['lec-draft-free'],
]);

for (const id of ['lec-pub-paid', 'lec-draft-paid', 'lec-pub-demo', 'lec-draft-demo']) LECTURES[id].topic = TOPIC_A;
LECTURES['lec-a-teacher-b-only'].topic = TOPIC_A_B_ONLY;
for (const id of ['lec-pub-demo-b', 'lec-pub-free-b', 'lec-pub-paid-b', 'lec-draft-demo-b', 'lec-draft-free-b']) {
  LECTURES[id].topic = TOPIC_B;
}
for (const id of ['lec-pub-free', 'lec-draft-free']) LECTURES[id].topic = TOPIC_COURSE;

const MATERIALS = {
  'mat-pub-paid': { id: 'mat-pub-paid', title: 'Paid Notes', fileSizeMb: 2.0, fileKey: CANARIES.pubMaterialKey, lectureId: 'lec-pub-paid', lecture: LECTURES['lec-pub-paid'] },
  'mat-draft-paid': { id: 'mat-draft-paid', title: 'Draft Notes', fileSizeMb: 2.5, fileKey: CANARIES.draftMaterialKey, lectureId: 'lec-draft-paid', lecture: LECTURES['lec-draft-paid'] },
  'mat-pub-demo': { id: 'mat-pub-demo', title: 'Demo Notes', fileSizeMb: 1.0, fileKey: CANARIES.pubMaterialKey, lectureId: 'lec-pub-demo', lecture: LECTURES['lec-pub-demo'] },
};

const COURSES_BY_SLUG = {
  'published-course': {
    id: 'course-pub',
    title: 'Published Course',
    slug: 'published-course',
    description: 'Published course overview.',
    isPublished: true,
    deletedAt: null,
    basePrice: 9999,
    discountedPrice: 7999,
    validityType: 'YEAR_1',
    learningOutcomes: ['Outcome 1'],
    category: { name: 'Engineering' },
    subjects: [
      {
        id: 'c-sub-1',
        title: 'Core Physics',
        order: 1,
        chapters: [
          {
            id: 'c-chap-1',
            title: 'Motion',
            order: 1,
            topics: [
              {
                id: 'c-top-1',
                title: 'Kinematics',
                order: 1,
                lectures: [
                  {
                    id: 'lec-course-pub-demo',
                    title: 'Published Demo Lecture',
                    order: 1,
                    videoProvider: 'YOUTUBE',
                    videoId: CANARIES.pubDemoVideoId,
                    durationSec: 600,
                    isDemo: true,
                    isFreeLearning: false,
                    isPublished: true,
                  },
                  {
                    id: CANARIES.draftDemoId,
                    title: CANARIES.draftDemoTitle,
                    order: 2,
                    videoProvider: 'YOUTUBE',
                    videoId: CANARIES.draftDemoVideoId,
                    durationSec: 600,
                    isDemo: true,
                    isFreeLearning: false,
                    isPublished: false,
                  },
                  {
                    id: 'lec-course-draft-paid',
                    title: CANARIES.draftPaidTitle,
                    order: 3,
                    videoProvider: 'YOUTUBE',
                    videoId: CANARIES.draftPaidVideoId,
                    durationSec: 1200,
                    isDemo: false,
                    isFreeLearning: false,
                    isPublished: false,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    reviews: [],
  },
};

function applyPrismaQuery(data, spec) {
  if (data === null || data === undefined || !spec || spec === true) return data;
  if (Array.isArray(data)) {
    let filtered = data;
    if (spec.where) {
      filtered = filtered.filter((item) =>
        Object.entries(spec.where).every(([k, v]) => item[k] === v)
      );
    }
    if (spec.orderBy?.order === 'asc') {
      filtered = [...filtered].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }
    if (spec.select) return filtered.map((item) => applyPrismaQuery(item, { select: spec.select }));
    return filtered;
  }
  if (typeof data === 'object' && spec.select) {
    const out = {};
    for (const [k, sub] of Object.entries(spec.select)) {
      if (!sub) continue;
      out[k] = sub === true ? data[k] : applyPrismaQuery(data[k], sub);
    }
    return out;
  }
  return data;
}

const ADMIN_BATCH_ASSIGNMENTS = [
  { batchId: 'batch-a', userId: 'batch-admin-a' },
  { batchId: 'batch-b', userId: 'batch-admin-b' },
];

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
      return ADMIN_BATCH_ASSIGNMENTS.find((a) => a.userId === uid && a.batchId === bid) || null;
    },
  },
  subject: {
    async findUnique({ where }) {
      return SUBJECTS[where.id] || null;
    },
    async findMany({ where }) {
      let rows = Object.values(SUBJECTS);
      if (typeof where?.batchId === 'string') rows = rows.filter((s) => s.batchId === where.batchId);
      if (where?.batch?.adminAssignments?.some?.adminProfile?.userId) {
        const uid = where.batch.adminAssignments.some.adminProfile.userId;
        const allowed = new Set(ADMIN_BATCH_ASSIGNMENTS.filter((a) => a.userId === uid).map((a) => a.batchId));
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
          subjects: [{ ...SUBJECTS['sub-a-only'], chapters: [] }],
        };
      }
      return null;
    },
    async findMany({ select }) {
      const row = {
        id: 'batch-a',
        name: 'Batch A',
        slug: 'batch-a',
        description: 'Batch A',
        targetExam: 'JEE',
        categoryId: 'cat-1',
        isPublished: true,
        basePrice: 10000,
        discountedPrice: 8000,
        validityType: 'YEAR_1',
        customDays: null,
        startDate: new Date(),
        endDate: new Date(),
        createdAt: new Date(),
        category: { id: 'cat-1', name: 'JEE', slug: 'jee' },
        adminAssignments: [
          {
            id: 'a-1',
            adminProfile: {
              designation: 'Lead',
              phone: CANARIES.adminPhone,
              user: { name: 'Batch A Admin', email: CANARIES.adminEmail },
            },
          },
        ],
        subjects: [],
      };
      return [applyPrismaQuery(row, { select })];
    },
  },
  course: {
    async findUnique(args) {
      const raw = COURSES_BY_SLUG[args.where.slug];
      if (!raw) return null;
      return args.select ? applyPrismaQuery(raw, { select: args.select }) : raw;
    },
  },
  fAQ: {
    async findMany() {
      return [];
    },
  },
  entitlement: {
    async findFirst({ where }) {
      if (where?.userId === 'stu-enrolled-1' && where?.batchId === 'batch-a') {
        return { id: 'ent-1', isActive: true, expiresAt: new Date(Date.now() + 86400000 * 30) };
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
    async upsert({ create }) {
      return {
        id: 'prog-1',
        lectureId: create.lectureId,
        lastPositionSec: create.lastPositionSec,
        isCompleted: create.completed,
      };
    },
  },
};

const repoRequire = Module.createRequire(path.join(repoRoot, 'package.json'));
const builtinSet = new Set(Module.builtinModules);
const originalLoad = Module._load;

Module._load = function patchedLoad(request, parent, isMain) {
  if (request === 'react') return reactProxy;
  if (request === 'next/server') return mockNextServer;
  if (request === 'next/headers') return mockNextHeaders;
  if (request === 'next/navigation') return mockNextNavigation;
  if (request === 'next/link') return { __esModule: true, default: mockLink };
  if (request === '@/lib/prisma') return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
  if (request === '@/lib/types') return require(compiled.types);
  if (request === '@/lib/auth/session') return require(compiled.session);
  if (request === '@/lib/auth/rbac') return require(compiled.rbac);
  if (request === '@/lib/auth/redirects') return require(compiled.redirects);
  if (request === '@/lib/services/entitlementService') return require(compiled.entitlementService);
  if (request === '@/lib/lms/sessionLeaseClient') {
    return {
      requestAcquireLease: async () => ({ status: 'error', error: 'Mock lease stopped' }),
      requestHeartbeatLease: async () => ({ ok: true }),
      requestReleaseLease: async () => {},
    };
  }
  if (request === '@/components/layout/Navbar') return { __esModule: true, default: StubComponent('Navbar') };
  if (request === '@/components/layout/Footer') return { __esModule: true, default: StubComponent('Footer') };
  if (request === '@/components/layout/FloatingWhatsApp') return { __esModule: true, default: StubComponent('FloatingWhatsApp') };
  if (request === '@/components/public/GeneralFaqs') return { __esModule: true, default: StubComponent('GeneralFaqs') };
  if (request === '@/components/lms/SessionWatermark') return { __esModule: true, default: StubComponent('SessionWatermark') };
  if (request === '@/components/lms/ViewOnlyPdfViewer') return { __esModule: true, default: StubComponent('ViewOnlyPdfViewer') };
  if (request === '@/components/lms/ReportProblemModal') return { __esModule: true, default: StubComponent('ReportProblemModal') };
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
const { getPostAuthDestination } = require(compiled.redirects);
const { EntitlementService } = require(compiled.entitlementService);
const { GET: getLecture } = require(compiled.lectureRoute);
const { GET: getMaterialView } = require(compiled.materialViewRoute);
const { POST: postProgress } = require(compiled.progressRoute);
const { GET: getBatch } = require(compiled.batchRoute);
const { GET: getPublicBatches } = require(compiled.publicBatchesRoute);
const CourseDetailPage = require(compiled.courseSlugPage).default;
const LmsLecturePlayerPage = require(compiled.lecturePlayerPage).default;

function setSession(user, overrides = {}) {
  if (!user) {
    mockCookiesState.token = null;
    return;
  }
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

async function renderPlayerForResponse(lectureId, apiResponse) {
  currentRouterLectureId = lectureId;
  hookSlots = [];
  pendingEffects = [];
  hookHarnessActive = true;
  const origFetch = global.fetch;
  global.fetch = async () => ({
    ok: apiResponse.status >= 200 && apiResponse.status < 300,
    status: apiResponse.status,
    async json() {
      return apiResponse.body;
    },
  });

  try {
    // Initial render registers useEffect (loadLecture)
    hookIndex = 0;
    React.createElement(LmsLecturePlayerPage);
    LmsLecturePlayerPage();
    // Run only first effect (loadLecture) cleanly and flush async microtasks
    if (pendingEffects[0]) {
      pendingEffects[0]();
      for (let i = 0; i < 10; i++) {
        await Promise.resolve();
      }
    }
    // Re-render after state transitions
    hookIndex = 0;
    const updatedTree = LmsLecturePlayerPage();
    return renderToStaticMarkup(updatedTree);
  } finally {
    global.fetch = origFetch;
    hookHarnessActive = false;
  }
}

function assertNoLeakage(body) {
  const s = JSON.stringify(body);
  for (const val of [
    CANARIES.pubPaidVideoId,
    CANARIES.draftPaidVideoId,
    CANARIES.draftDemoVideoId,
    CANARIES.draftFreeVideoId,
    CANARIES.pubMaterialKey,
    CANARIES.draftMaterialKey,
  ]) {
    assert(!s.includes(val), `Response leaked sensitive value: ${val}`);
  }
  assert(!s.includes('"videoId"'), 'Error response must not contain videoId');
  assert(!s.includes('"fileKey"'), 'Error response must not contain fileKey');
  assert(!s.includes('"signedUrl"'), 'Error response must not contain signedUrl');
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
  // Verify src/app/player/ does not exist
  assert.strictEqual(fs.existsSync(path.join(repoRoot, 'src', 'app', 'player')), false, 'src/app/player must not exist');

  let courseHtml = '';
  const courseEl = await CourseDetailPage({ params: { slug: 'published-course' } });
  courseHtml = renderToStaticMarkup(courseEl);

  // ---- DEMO ROUTING & AUTHENTICATION (1-8) ----
  await runTest(1, 'Published course demo link points to /lms/lecture/[id]', async () => {
    assert(courseHtml.includes('/lms/lecture/lec-course-pub-demo'), 'course page must link published demo to /lms/lecture/[id]');
  });

  await runTest(2, 'No generated course-page link points to /player/demo/[id]', async () => {
    assert(!courseHtml.includes('/player/demo/'), 'course page must contain zero /player/demo/ links');
  });

  await runTest(3, 'Unpublished demo lectures do not receive playable links', async () => {
    assert(!courseHtml.includes(CANARIES.draftDemoId), 'unpublished demo lecture ID must not appear in course HTML');
    assert(!courseHtml.includes(CANARIES.draftDemoTitle), 'unpublished demo lecture title must not appear in course HTML');
  });

  await runTest(4, 'Unauthenticated player/API access produces 401 and Sign In Required UI', async () => {
    setSession(null);
    const apiRes = await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } });
    assert.strictEqual(apiRes.status, 401);
    const html401 = await renderPlayerForResponse('lec-pub-demo', apiRes);
    assert(html401.includes('Sign In Required'), 'player UI must render Sign In Required on HTTP 401');
  });

  await runTest(5, 'Player Sign-In action uses existing Google authentication route (/api/auth/google/signin)', async () => {
    setSession(null);
    const apiRes = await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } });
    const html401 = await renderPlayerForResponse('lec-pub-demo', apiRes);
    assert(html401.includes('href="/api/auth/google/signin"'), '401 UI must link to existing Google OAuth route');
  });

  await runTest(6, 'Existing safe redirect logic preserved (no open redirects introduced)', async () => {
    assert.strictEqual(getPostAuthDestination({ role: 'STUDENT' }), '/student/dashboard');
    assert.strictEqual(getPostAuthDestination({ role: 'BATCH_ADMIN', twoFactorVerified: false }), '/admin/login?requires2fa=true');
    assert.strictEqual(getPostAuthDestination({ role: 'BATCH_ADMIN', twoFactorVerified: true }), '/admin/analytics');
  });

  await runTest(7, 'HTTP 403 renders Access Denied (not Sign In Required) cleanly distinct from HTTP 401', async () => {
    setSession(USERS.unentitledStudent);
    const apiRes = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    assert.strictEqual(apiRes.status, 403);
    const html403 = await renderPlayerForResponse('lec-pub-paid', apiRes);
    assert(html403.includes('Access Denied'), '403 state must display Access Denied');
    assert(!html403.includes('Sign In Required'), '403 state must NOT show Sign In Required');
    assert(!html403.includes('/api/auth/google/signin'), '403 state must NOT prompt Google sign-in');
  });

  await runTest(8, 'No lecture video or private material data is rendered before authorization', async () => {
    setSession(null);
    const api401 = await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } });
    const html401 = await renderPlayerForResponse('lec-pub-demo', api401);
    assertNoLeakage(api401.body);
    assert(!html401.includes('youtube-nocookie.com'), '401 UI must not render video iframe');
    assert(!html401.includes(CANARIES.pubDemoVideoId), '401 UI must not render videoId');

    setSession(USERS.unentitledStudent);
    const api403 = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    const html403 = await renderPlayerForResponse('lec-pub-paid', api403);
    assertNoLeakage(api403.body);
    assert(!html403.includes('youtube-nocookie.com'), '403 UI must not render video iframe');
    assert(!html403.includes(CANARIES.pubPaidVideoId), '403 UI must not render videoId');
  });

  // ---- STUDENT ACCESS (9-15) ----
  await runTest(9, 'Authenticated unentitled STUDENT accesses published demo content', async () => {
    setSession(USERS.unentitledStudent);
    const lec = await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } });
    const mat = await getMaterialView(makeReq(), { params: { id: 'mat-pub-demo' } });
    const prog = await postProgress(makeReq('http://localhost:3000/api/lms/progress', { lectureId: 'lec-pub-demo', lastPositionSec: 30 }));
    assert.strictEqual(lec.status, 200);
    assert.strictEqual(lec.body.lecture.videoId, CANARIES.pubDemoVideoId);
    assert.strictEqual(mat.status, 200);
    assert.strictEqual(prog.status, 200);
  });

  await runTest(10, 'Authenticated unentitled STUDENT accesses published free-learning content', async () => {
    setSession(USERS.unentitledStudent);
    const lec = await getLecture(makeReq(), { params: { id: 'lec-pub-free' } });
    assert.strictEqual(lec.status, 200);
    assert.strictEqual(lec.body.lecture.videoId, CANARIES.pubFreeVideoId);
  });

  await runTest(11, 'STUDENT denied (403) unpublished demo content', async () => {
    setSession(USERS.enrolledStudent);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-demo' } });
    assert.strictEqual(res.status, 403);
    assertNoLeakage(res.body);
  });

  await runTest(12, 'STUDENT denied (403) unpublished free-learning content', async () => {
    setSession(USERS.enrolledStudent);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-free' } });
    assert.strictEqual(res.status, 403);
    assertNoLeakage(res.body);
  });

  await runTest(13, 'STUDENT denied (403) unpublished paid lecture & material', async () => {
    setSession(USERS.enrolledStudent);
    const lec = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    const mat = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
    assert.strictEqual(lec.status, 403);
    assert.strictEqual(mat.status, 403);
    assertNoLeakage(lec.body);
    assertNoLeakage(mat.body);
  });

  await runTest(14, 'Entitled STUDENT retains access to published paid lectures & materials', async () => {
    setSession(USERS.enrolledStudent);
    const lec = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    const mat = await getMaterialView(makeReq(), { params: { id: 'mat-pub-paid' } });
    assert.strictEqual(lec.status, 200);
    assert.strictEqual(mat.status, 200);
  });

  await runTest(15, 'Unauthenticated API requests cannot retrieve lecture, material, or record progress (401)', async () => {
    setSession(null);
    assert.strictEqual((await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } })).status, 401);
    assert.strictEqual((await getMaterialView(makeReq(), { params: { id: 'mat-pub-demo' } })).status, 401);
    assert.strictEqual(
      (await postProgress(makeReq('http://localhost:3000/api/lms/progress', { lectureId: 'lec-pub-demo', lastPositionSec: 10 }))).status,
      401
    );
  });

  // ---- BATCH_ADMIN POLICY B (16-25) ----
  await runTest(16, 'Policy B: Unassigned BATCH_ADMIN cannot access published demo lectures (403)', async () => {
    setSession(USERS.batchAdminA);
    const lec = await getLecture(makeReq(), { params: { id: 'lec-pub-demo-b' } });
    assert.strictEqual(lec.status, 403);
    assertNoLeakage(lec.body);
  });

  await runTest(17, 'Policy B: Unassigned BATCH_ADMIN cannot access published free-learning lectures (403)', async () => {
    setSession(USERS.batchAdminA);
    const lecB = await getLecture(makeReq(), { params: { id: 'lec-pub-free-b' } });
    const lecCourse = await getLecture(makeReq(), { params: { id: 'lec-pub-free' } });
    assert.strictEqual(lecB.status, 403);
    assert.strictEqual(lecCourse.status, 403);
    assertNoLeakage(lecB.body);
  });

  await runTest(18, 'Policy B: Unassigned BATCH_ADMIN cannot access unpublished demo lectures (403)', async () => {
    setSession(USERS.batchAdminA);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-demo-b' } });
    assert.strictEqual(res.status, 403);
    assertNoLeakage(res.body);
  });

  await runTest(19, 'Policy B: Unassigned BATCH_ADMIN cannot access unpublished free-learning lectures (403)', async () => {
    setSession(USERS.batchAdminA);
    const res = await getLecture(makeReq(), { params: { id: 'lec-draft-free-b' } });
    assert.strictEqual(res.status, 403);
    assertNoLeakage(res.body);
  });

  await runTest(20, 'Policy B: Unassigned BATCH_ADMIN cannot access published paid lectures outside scope (403)', async () => {
    setSession(USERS.batchAdminA);
    const res = await getLecture(makeReq(), { params: { id: 'lec-pub-paid-b' } });
    assert.strictEqual(res.status, 403);
    assertNoLeakage(res.body);
  });

  await runTest(21, 'Assigned BATCH_ADMIN retains authorized published lecture & material access (200)', async () => {
    setSession(USERS.batchAdminA);
    const paid = await getLecture(makeReq(), { params: { id: 'lec-pub-paid' } });
    const demo = await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } });
    const mat = await getMaterialView(makeReq(), { params: { id: 'mat-pub-demo' } });
    assert.strictEqual(paid.status, 200);
    assert.strictEqual(demo.status, 200);
    assert.strictEqual(mat.status, 200);
  });

  await runTest(22, 'Assigned BATCH_ADMIN retains authorized draft-preview access within scope (200)', async () => {
    setSession(USERS.batchAdminA);
    const draftPaid = await getLecture(makeReq(), { params: { id: 'lec-draft-paid' } });
    const draftDemo = await getLecture(makeReq(), { params: { id: 'lec-draft-demo' } });
    const draftMat = await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } });
    assert.strictEqual(draftPaid.status, 200);
    assert.strictEqual(draftDemo.status, 200);
    assert.strictEqual(draftMat.status, 200);
  });

  await runTest(23, 'Assigned BATCH_ADMIN cannot access another batch or restricted subject (403)', async () => {
    setSession(USERS.batchAdminA);
    const res = await getLecture(makeReq(), { params: { id: 'lec-a-teacher-b-only' } });
    assert.strictEqual(res.status, 403);
  });

  await runTest(24, 'Unassigned BATCH_ADMIN cannot create progress records for public lectures outside scope (403)', async () => {
    setSession(USERS.batchAdminA);
    const res = await postProgress(
      makeReq('http://localhost:3000/api/lms/progress', { lectureId: 'lec-pub-demo-b', lastPositionSec: 45 })
    );
    assert.strictEqual(res.status, 403);
  });

  await runTest(25, 'SUPER_ADMIN retains authorized published and unpublished access (200)', async () => {
    setSession(USERS.superAdmin);
    assert.strictEqual((await getLecture(makeReq(), { params: { id: 'lec-draft-demo-b' } })).status, 200);
    assert.strictEqual((await getLecture(makeReq(), { params: { id: 'lec-pub-free-b' } })).status, 200);
    assert.strictEqual((await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } })).status, 200);
  });

  // ---- REGRESSION (26-30) ----
  await runTest(26, 'D.7B unpublished lecture/material protections remain intact', async () => {
    setSession(USERS.enrolledStudent);
    assert.strictEqual((await getMaterialView(makeReq(), { params: { id: 'mat-draft-paid' } })).status, 403);
  });

  await runTest(27, 'D.7D fail-closed behavior for missing/undefined isPublished remains intact', async () => {
    const omitted = await EntitlementService.checkLectureAccess('stu-enrolled-1', 'STUDENT', {
      isDemo: true,
      isFreeLearning: true,
      batchId: 'batch-a',
    });
    const undef = await EntitlementService.checkLectureAccess('stu-enrolled-1', 'STUDENT', {
      isDemo: true,
      isFreeLearning: true,
      isPublished: undefined,
      batchId: 'batch-a',
    });
    assert.deepStrictEqual(omitted, { hasAccess: false, isPublic: false });
    assert.deepStrictEqual(undef, { hasAccess: false, isPublic: false });
  });

  await runTest(28, 'D.5 cross-batch isolation remains intact', async () => {
    setSession(USERS.batchAdminB);
    assert.strictEqual((await getBatch(makeReq(), { params: { id: 'batch-a' } })).status, 403);
  });

  await runTest(29, 'D.7A public batches sanitization remains intact', async () => {
    setSession(null);
    const pub = await getPublicBatches(makeReq('http://localhost:3000/api/public/batches'));
    assert.strictEqual(pub.status, 200);
    const raw = JSON.stringify(pub.body);
    assert(!raw.includes(CANARIES.adminEmail) && !raw.includes(CANARIES.adminPhone));
  });

  await runTest(30, 'Auth, 2FA, tokenVersion, mustChangePassword, and player watermark/authorized rendering intact', async () => {
    setSession(USERS.superAdmin, { twoFactorVerified: false });
    assert.strictEqual((await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } })).status, 401);
    setSession(USERS.enrolledStudent, { tokenVersion: 99 });
    assert.strictEqual((await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } })).status, 401);
    setSession(USERS.mustChangeAdmin, { mustChangePassword: true });
    assert.strictEqual((await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } })).status, 401);

    setSession(USERS.unentitledStudent);
    const api200 = await getLecture(makeReq(), { params: { id: 'lec-pub-demo' } });
    capturedClientProps = [];
    const html200 = await renderPlayerForResponse('lec-pub-demo', api200);
    assert(html200.includes(`https://www.youtube-nocookie.com/embed/${CANARIES.pubDemoVideoId}`), 'authorized player renders video embed');
    const watermarkProps = capturedClientProps.find((c) => c.component === 'SessionWatermark')?.props;
    assert(watermarkProps && watermarkProps.studentEmail === USERS.unentitledStudent.email, 'SessionWatermark receives authenticated viewer email');
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  console.log(`\nPhase D.7F Test Summary: ${passed}/${results.length} passed`);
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
