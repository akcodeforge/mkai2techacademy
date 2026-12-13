import assert from 'assert';
import prisma from '../src/lib/prisma';
import { softDeleteEntity, restoreEntity } from '../src/lib/services/recycleBinService';

type EntityState = {
  course: { id: string; title: string; slug: string; deletedAt: Date | null } | null;
  batch: { id: string; name: string; slug: string; deletedAt: Date | null } | null;
  recycleBinItem: any | null;
  auditEvents: any[];
  failAudit?: boolean;
  failUpdate?: boolean;
  rolledBack?: boolean;
};

function setupMock(state: EntityState) {
  (prisma as any).course = {
    findUnique: async () => (state.course ? { ...state.course } : null),
    update: async ({ data }: any) => {
      if (state.failUpdate) throw new Error('Course update failed');
      if (!state.course) throw new Error('Course not found');
      state.course = { ...state.course, ...data };
      return state.course;
    },
  };
  (prisma as any).batch = {
    findUnique: async () => (state.batch ? { ...state.batch } : null),
    update: async ({ data }: any) => {
      if (state.failUpdate) throw new Error('Batch update failed');
      if (!state.batch) throw new Error('Batch not found');
      state.batch = { ...state.batch, ...data };
      return state.batch;
    },
  };
  (prisma as any).recycleBinItem = {
    create: async ({ data }: any) => {
      state.recycleBinItem = { id: 'rb-1', ...data };
      return state.recycleBinItem;
    },
    findUnique: async ({ where }: any) =>
      state.recycleBinItem && state.recycleBinItem.id === where.id ? state.recycleBinItem : null,
    delete: async () => {
      state.recycleBinItem = null;
      return { id: 'rb-1' };
    },
  };
  (prisma as any).user = {
    findUnique: async () => ({ id: 'admin-1', role: 'SUPER_ADMIN', isActive: true, deletedAt: null }),
  };
  (prisma as any).auditEvent = {
    create: async ({ data }: any) => {
      if (state.failAudit) throw new Error('Audit write failed');
      state.auditEvents.push(data);
      return { id: 'audit-1', ...data };
    },
  };

  (prisma as any).$transaction = async (fn: (tx: any) => Promise<any>) => {
    const snapCourse = state.course ? { ...state.course } : null;
    const snapBatch = state.batch ? { ...state.batch } : null;
    const snapRb = state.recycleBinItem ? { ...state.recycleBinItem } : null;
    const snapAudits = [...state.auditEvents];
    const tx = {
      course: (prisma as any).course,
      batch: (prisma as any).batch,
      recycleBinItem: (prisma as any).recycleBinItem,
      user: (prisma as any).user,
      auditEvent: (prisma as any).auditEvent,
    };
    try {
      return await fn(tx);
    } catch (err) {
      state.course = snapCourse;
      state.batch = snapBatch;
      state.recycleBinItem = snapRb;
      state.auditEvents = snapAudits;
      state.rolledBack = true;
      throw err;
    }
  };
}

function makeState(): EntityState {
  return {
    course: { id: 'course-1', title: 'DSA Mastery', slug: 'dsa-mastery', deletedAt: null },
    batch: { id: 'batch-1', name: 'Batch Alpha', slug: 'batch-alpha', deletedAt: null },
    recycleBinItem: null,
    auditEvents: [],
  };
}

async function main() {
  let passed = 0;
  const test = async (name: string, fn: () => Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  await test('1. Course soft-delete & restore preserves ID/fields, removes RecycleBinItem, emits ENTITY_RESTORED', async () => {
    const s = makeState();
    setupMock(s);
    const rb = await softDeleteEntity({ entityType: 'Course', entityId: 'course-1', adminId: 'admin-1' });
    assert(s.course?.deletedAt instanceof Date);
    assert.strictEqual(rb.entityType, 'Course');
    const res = await restoreEntity(rb.id, 'admin-1');
    assert.strictEqual(res.success, true);
    assert.strictEqual(s.course?.id, 'course-1');
    assert.strictEqual(s.course?.title, 'DSA Mastery');
    assert.strictEqual(s.course?.deletedAt, null);
    assert.strictEqual(s.recycleBinItem, null);
    assert.strictEqual(s.auditEvents[1].action, 'ENTITY_RESTORED');
  });

  await test('2. Batch soft-delete & restore preserves ID/fields, removes RecycleBinItem, emits ENTITY_RESTORED', async () => {
    const s = makeState();
    setupMock(s);
    const rb = await softDeleteEntity({ entityType: 'Batch', entityId: 'batch-1', adminId: 'admin-1' });
    assert(s.batch?.deletedAt instanceof Date);
    assert.strictEqual(rb.entityType, 'Batch');
    const res = await restoreEntity(rb.id, 'admin-1');
    assert.strictEqual(res.success, true);
    assert.strictEqual(s.batch?.id, 'batch-1');
    assert.strictEqual(s.batch?.name, 'Batch Alpha');
    assert.strictEqual(s.batch?.deletedAt, null);
    assert.strictEqual(s.recycleBinItem, null);
    assert.strictEqual(s.auditEvents[1].action, 'ENTITY_RESTORED');
  });

  await test('3. Transaction rollback on audit or update failure during restore', async () => {
    const s1 = makeState();
    setupMock(s1);
    const rb1 = await softDeleteEntity({ entityType: 'Course', entityId: 'course-1', adminId: 'admin-1' });
    s1.failAudit = true;
    await assert.rejects(() => restoreEntity(rb1.id, 'admin-1'), /Audit write failed/);
    assert.strictEqual(s1.rolledBack, true);
    assert(s1.course?.deletedAt instanceof Date);
    assert(s1.recycleBinItem !== null);

    const s2 = makeState();
    setupMock(s2);
    const rb2 = await softDeleteEntity({ entityType: 'Batch', entityId: 'batch-1', adminId: 'admin-1' });
    s2.failUpdate = true;
    await assert.rejects(() => restoreEntity(rb2.id, 'admin-1'), /Batch update failed/);
    assert.strictEqual(s2.rolledBack, true);
    assert(s2.recycleBinItem !== null);
  });

  await test('4. Repeated and invalid restore attempts rejected safely', async () => {
    const s = makeState();
    setupMock(s);
    const rb = await softDeleteEntity({ entityType: 'Course', entityId: 'course-1', adminId: 'admin-1' });
    await restoreEntity(rb.id, 'admin-1');
    await assert.rejects(() => restoreEntity(rb.id, 'admin-1'), /Item not found/);
    await assert.rejects(() => restoreEntity('rb-invalid', 'admin-1'), /Item not found/);
  });

  console.log(`\nALL ${passed}/4 TEST GROUPS PASSED`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
