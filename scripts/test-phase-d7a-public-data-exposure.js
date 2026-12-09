/**
 * Security & Regression Test Suite — Phase D.7A (Public Data Exposure Remediation)
 *
 * Tests actual compiled Next.js route handler (`GET /api/public/batches`) and both
 * Server Components (`src/app/batches/page.tsx`, `src/app/batches/[slug]/page.tsx`)
 * using synthetic canary values for private/credential fields.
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
process.env.NEXTAUTH_SECRET = 'isolated_phase_d7a_jwt_secret_minimum_32_bytes';

const compiledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mkai2-phase-d7a-tests-'));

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
  publicBatchesRoute: transpileFile('src/app/api/public/batches/route.ts', 'publicBatchesRoute.js'),
  batchesPage: transpileFile('src/app/batches/page.tsx', 'batchesPage.js', true),
  batchSlugPage: transpileFile('src/app/batches/[slug]/page.tsx', 'batchSlugPage.js', true),
};

// Synthetic canary secrets/PII (never real credentials)
const CANARIES = {
  bcryptHash: '$2b$12$SyntheticCanaryBcryptHashValue99999999999999999999999',
  userId: 'synthetic-user-id-canary-0001',
  userEmail: 'synthetic.teacher.canary@example.invalid',
  twoFactorSecret: 'enc:v1:SYNTHETIC_IV:SYNTHETIC_TAG:SYNTHETIC_TOTP_CANARY',
  recoveryCode: 'SYNTH-9999-CANARY',
  inactivityTimeoutMins: 47,
};

const syntheticBatches = [
  {
    id: 'batch-jee-1',
    name: 'JEE Master Batch Synthetic',
    slug: 'jee-master-synthetic',
    description: 'Comprehensive synthetic coaching batch.',
    targetExam: 'JEE Advanced 2027',
    categoryId: 'cat-jee',
    isPublished: true,
    basePrice: 28999,
    discountedPrice: 21999,
    validityType: 'YEAR_1',
    customDays: null,
    startDate: new Date('2026-11-15T00:00:00.000Z'),
    endDate: new Date('2027-11-15T00:00:00.000Z'),
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    category: {
      id: 'cat-jee',
      name: 'JEE',
      slug: 'jee',
      description: 'Engineering entrance',
    },
    adminAssignments: [
      {
        id: 'assign-1',
        batchId: 'batch-jee-1',
        adminProfileId: 'admin-prof-canary-1',
        adminProfile: {
          id: 'admin-prof-canary-1',
          userId: CANARIES.userId,
          designation: 'Senior Mathematics Lead',
          phone: CANARIES.bcryptHash,
          inactivityTimeoutMins: CANARIES.inactivityTimeoutMins,
          user: {
            id: CANARIES.userId,
            email: CANARIES.userEmail,
            name: 'Prof. Synthetic Sharma',
            twoFactorSecret: CANARIES.twoFactorSecret,
            recoveryCodes: [CANARIES.recoveryCode],
          },
        },
      },
    ],
    subjects: [
      {
        id: 'subj-1',
        title: 'Calculus',
        chapters: [
          {
            id: 'chap-1',
            title: 'Limits',
            topics: [{ id: 'top-1', lectures: [{ id: 'lec-1', videoId: 'SYNTH_VIDEO_ID_SECRET' }] }],
          },
        ],
      },
    ],
  },
  {
    id: 'batch-neet-2',
    name: 'NEET Achievers Synthetic',
    slug: 'neet-achievers-synthetic',
    description: 'Medical entrance cohort.',
    targetExam: 'NEET UG 2027',
    categoryId: 'cat-neet',
    isPublished: true,
    basePrice: 8000,
    discountedPrice: 6500,
    validityType: 'MONTHS_6',
    customDays: null,
    startDate: new Date('2026-11-20T00:00:00.000Z'),
    endDate: new Date('2027-05-20T00:00:00.000Z'),
    createdAt: new Date('2026-11-02T00:00:00.000Z'),
    category: {
      id: 'cat-neet',
      name: 'NEET',
      slug: 'neet',
      description: 'Medical entrance',
    },
    adminAssignments: [],
    subjects: [],
  },
];

const capturedPrismaCalls = [];

function applySelect(obj, select) {
  if (!obj || typeof obj !== 'object') return obj;
  if (!select) return JSON.parse(JSON.stringify(obj));
  const out = {};
  for (const [k, v] of Object.entries(select)) {
    if (!v) continue;
    const val = obj[k];
    if (v === true) {
      out[k] = val instanceof Date ? val : Array.isArray(val) ? [...val] : val;
    } else if (typeof v === 'object') {
      const subSelect = v.select || (v.include ? undefined : undefined);
      if (Array.isArray(val)) {
        out[k] = val.map((item) => (v.select ? applySelect(item, v.select) : JSON.parse(JSON.stringify(item))));
      } else if (val && typeof val === 'object') {
        out[k] = v.select ? applySelect(val, v.select) : JSON.parse(JSON.stringify(val));
      } else {
        out[k] = val;
      }
    }
  }
  return out;
}

function filterBatches(where = {}) {
  return syntheticBatches.filter((b) => {
    if (where.isPublished !== undefined && b.isPublished !== where.isPublished) return false;
    if (where.targetExam && b.targetExam !== where.targetExam) return false;
    if (where.category?.slug && b.category.slug !== where.category.slug) return false;
    if (where.basePrice?.lte !== undefined && b.basePrice > where.basePrice.lte) return false;
    if (where.basePrice?.gte !== undefined && b.basePrice < where.basePrice.gte) return false;
    if (Array.isArray(where.OR)) {
      const hit = where.OR.some((clause) => {
        if (clause.name?.contains) return b.name.includes(clause.name.contains);
        if (clause.description?.contains) return b.description.includes(clause.description.contains);
        if (clause.targetExam?.contains) return (b.targetExam || '').includes(clause.targetExam.contains);
        return false;
      });
      if (!hit) return false;
    }
    return true;
  });
}

// Configurable mode to verify DTO strips extra properties even if DB mock returned raw objects
let simulateLeakyOrmReturn = false;

const mockPrisma = {
  category: {
    findMany: async () => syntheticBatches.map((b) => b.category),
  },
  fAQ: {
    findMany: async () => [],
  },
  batch: {
    count: async ({ where } = {}) => filterBatches(where).length,
    findMany: async (args = {}) => {
      capturedPrismaCalls.push({ op: 'batch.findMany', args });
      const filtered = filterBatches(args.where);
      const skip = args.skip || 0;
      const take = args.take || filtered.length;
      const slice = filtered.slice(skip, skip + take);
      if (simulateLeakyOrmReturn) {
        return slice.map((b) => JSON.parse(JSON.stringify({ ...b, startDate: b.startDate, endDate: b.endDate, createdAt: b.createdAt })));
      }
      return args.select ? slice.map((b) => applySelect(b, args.select)) : slice;
    },
    findUnique: async (args = {}) => {
      capturedPrismaCalls.push({ op: 'batch.findUnique', args });
      const b = syntheticBatches.find((x) => x.slug === args.where?.slug);
      if (!b) return null;
      return args.select ? applySelect(b, args.select) : b;
    },
  },
};

class MockNextResponse {
  constructor(body, init = {}) {
    this._body = body;
    this.status = init.status || 200;
  }
  async json() {
    return this._body;
  }
  static json(data, init = {}) {
    return new MockNextResponse(data, init);
  }
}

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'next/server') return { NextResponse: MockNextResponse, NextRequest: class {} };
  if (request === 'next/navigation') return { notFound: () => { throw new Error('NOT_FOUND'); } };
  if (request === 'next/link') {
    return ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children);
  }
  if (request === '@/lib/prisma') return { __esModule: true, default: mockPrisma, prisma: mockPrisma };
  if (request === '@/lib/auth/session') return { getSessionUser: async () => null };
  if (request === '@/components/layout/Navbar') return () => React.createElement('nav', null, 'Navbar');
  if (request === '@/components/layout/Footer') return () => React.createElement('footer', null, 'Footer');
  if (request === '@/components/layout/FloatingWhatsApp') return () => React.createElement('div', null);
  if (request === 'lucide-react') {
    return new Proxy({}, { get: (_t, prop) => () => React.createElement('svg', { 'data-icon': String(prop) }) });
  }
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
  const publicBatchesRoute = require(compiled.publicBatchesRoute);
  const BatchesPage = require(compiled.batchesPage).default;
  const BatchDetailPage = require(compiled.batchSlugPage).default;

  let passed = 0;
  function check(cond, desc) {
    assert.ok(cond, `FAILED: ${desc}`);
    passed += 1;
    console.log(`  PASS: ${desc}`);
  }

  function assertNoSensitiveData(serialized, contextLabel) {
    check(!serialized.includes('"phone"'), `${contextLabel}: AdminProfile.phone field absent`);
    check(!serialized.includes(CANARIES.bcryptHash), `${contextLabel}: bcrypt password hash absent`);
    check(!serialized.includes(CANARIES.userEmail), `${contextLabel}: teacher email absent`);
    check(!serialized.includes(CANARIES.userId), `${contextLabel}: internal user ID absent`);
    check(!serialized.includes('twoFactorSecret') && !serialized.includes(CANARIES.twoFactorSecret), `${contextLabel}: twoFactorSecret absent`);
    check(!serialized.includes('recoveryCodes') && !serialized.includes(CANARIES.recoveryCode), `${contextLabel}: recoveryCodes absent`);
    check(!serialized.includes('inactivityTimeoutMins') && !serialized.includes(String(CANARIES.inactivityTimeoutMins)), `${contextLabel}: inactivityTimeoutMins absent`);
  }

  try {
    console.log('=== PHASE D.7A PUBLIC DATA EXPOSURE REMEDIATION TESTS ===');

    // 1, 3, 4, 5-11: Unauthenticated API listing
    capturedPrismaCalls.length = 0;
    const listRes = await publicBatchesRoute.GET({ url: 'http://localhost:3000/api/public/batches' });
    const listJson = await listRes.json();
    const listSerialized = JSON.stringify(listJson);
    check(listRes.status === 200 && listJson.success === true && listJson.data.length === 2, '1. Unauthenticated public batch listing returns 200 with batches');
    const firstAssignment = listJson.data[0].adminAssignments[0];
    check(firstAssignment.adminProfile.user.name === 'Prof. Synthetic Sharma', '3. Teacher display name preserved in API response');
    check(firstAssignment.adminProfile.designation === 'Senior Mathematics Lead', '4. Teacher designation preserved in API response');
    assertNoSensitiveData(listSerialized, 'API /api/public/batches');

    // Verify Prisma select structure itself never uses `include` on adminAssignments/adminProfile/user
    const apiBatchCall = capturedPrismaCalls.find((c) => c.op === 'batch.findMany');
    check(
      Boolean(apiBatchCall?.args?.select?.adminAssignments?.select?.adminProfile?.select?.user?.select?.name) &&
        !apiBatchCall?.args?.include &&
        !apiBatchCall?.args?.select?.adminAssignments?.select?.adminProfile?.select?.phone &&
        !apiBatchCall?.args?.select?.adminAssignments?.select?.adminProfile?.select?.inactivityTimeoutMins &&
        !apiBatchCall?.args?.select?.adminAssignments?.select?.adminProfile?.select?.user?.select?.email &&
        !apiBatchCall?.args?.select?.adminAssignments?.select?.adminProfile?.select?.user?.select?.id,
      'API Prisma query uses strict nested select (zero include, zero private fields requested)'
    );

    // 12: Even if an ORM/mock returns unrequested raw properties, DTO strips all private fields before serialization
    simulateLeakyOrmReturn = true;
    const dtoRes = await publicBatchesRoute.GET({ url: 'http://localhost:3000/api/public/batches' });
    const dtoJson = await dtoRes.json();
    const dtoSerialized = JSON.stringify(dtoJson);
    simulateLeakyOrmReturn = false;
    check(
      !dtoSerialized.includes(CANARIES.bcryptHash) &&
        !dtoSerialized.includes(CANARIES.userEmail) &&
        !dtoSerialized.includes(CANARIES.userId) &&
        !dtoSerialized.includes(CANARIES.twoFactorSecret) &&
        !dtoSerialized.includes(CANARIES.recoveryCode) &&
        !dtoSerialized.includes('"phone"') &&
        !dtoSerialized.includes('inactivityTimeoutMins'),
      '12. Public DTO strips extra nested private fields even if ORM returns raw columns'
    );

    // 13: Filtering & Pagination preserved
    const filterRes = await publicBatchesRoute.GET({
      url: 'http://localhost:3000/api/public/batches?q=NEET&category=neet&price=under_10k&page=1&limit=1',
    });
    const filterJson = await filterRes.json();
    check(
      filterRes.status === 200 &&
        filterJson.data.length === 1 &&
        filterJson.data[0].slug === 'neet-achievers-synthetic' &&
        filterJson.pagination.total === 1 &&
        filterJson.pagination.page === 1 &&
        filterJson.pagination.limit === 1 &&
        filterJson.pagination.hasMore === false,
      '13. Public batch filtering (q, category, price) and pagination remain functional'
    );

    // 2, 14: Both public Server Components retain output & strictly select only public fields
    capturedPrismaCalls.length = 0;
    const batchesEl = await BatchesPage({ searchParams: {} });
    const batchesHtml = renderToStaticMarkup(batchesEl);
    check(
      batchesHtml.includes('JEE Master Batch Synthetic') &&
        batchesHtml.includes('Prof. Synthetic Sharma') &&
        !batchesHtml.includes(CANARIES.bcryptHash) &&
        !batchesHtml.includes(CANARIES.userEmail) &&
        !batchesHtml.includes(CANARIES.userId) &&
        !batchesHtml.includes(CANARIES.twoFactorSecret) &&
        !batchesHtml.includes(CANARIES.recoveryCode),
      '14a. /batches Server Component renders expected batch & teacher names with zero leaked fields'
    );
    const listPageCall = capturedPrismaCalls.find(
      (c) => c.op === 'batch.findMany' && c.args?.select?.adminAssignments
    );
    check(
      Boolean(listPageCall?.args?.select?.adminAssignments?.select?.adminProfile?.select?.user?.select?.name) &&
        capturedPrismaCalls.every((c) => !c.args?.include),
      '14b. /batches Server Component uses strict nested select across all queries (zero include)'
    );

    capturedPrismaCalls.length = 0;
    const detailEl = await BatchDetailPage({ params: { slug: 'jee-master-synthetic' } });
    const detailHtml = renderToStaticMarkup(detailEl);
    check(
      detailHtml.includes('JEE Master Batch Synthetic') &&
        detailHtml.includes('Prof. Synthetic Sharma') &&
        detailHtml.includes('Senior Mathematics Lead') &&
        detailHtml.includes('Calculus') &&
        !detailHtml.includes(CANARIES.bcryptHash) &&
        !detailHtml.includes(CANARIES.userEmail) &&
        !detailHtml.includes(CANARIES.userId) &&
        !detailHtml.includes(CANARIES.twoFactorSecret) &&
        !detailHtml.includes(CANARIES.recoveryCode) &&
        !detailHtml.includes('SYNTH_VIDEO_ID_SECRET'),
      '2 & 14c. /batches/[slug] Server Component renders batch, teacher name, designation & syllabus with zero sensitive fields'
    );
    const detailPageCall = capturedPrismaCalls.find((c) => c.op === 'batch.findUnique');
    check(
      Boolean(detailPageCall?.args?.select?.adminAssignments?.select?.adminProfile?.select?.user?.select?.name) &&
        !detailPageCall?.args?.include &&
        !detailPageCall?.args?.select?.adminAssignments?.select?.adminProfile?.select?.phone &&
        !detailPageCall?.args?.select?.adminAssignments?.select?.adminProfile?.select?.user?.select?.email,
      '14d. /batches/[slug] Server Component uses strict nested select (zero include)'
    );

    console.log(`\nALL PHASE D.7A PUBLIC DATA EXPOSURE TESTS PASSED: ${passed}/${passed}`);
  } finally {
    Module._load = originalLoad;
    fs.rmSync(compiledDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
