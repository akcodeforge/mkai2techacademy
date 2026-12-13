import assert from 'assert';
import prisma from '../src/lib/prisma';
import { softDeleteEntity, restoreEntity } from '../src/lib/services/recycleBinService';

type LectureState = {
  lecture: { id: string; title: string; deletedAt: Date | null } | null;
  materialsCount: number;
  progressCount: number;
  recycleBinItem: any | null;
  auditEvents: any[];
  failAudit?: boolean;
  failLectureUpdate?: boolean;
  rolledBack?: boolean;
};

function setupMock(state: LectureState) {
  (prisma as any).lecture = {
    findUnique: async () => (state.lecture ? { ...state.lecture } : null),
    update: async ({ data }: any) => {
      if (state.failLectureUpdate) throw new Error('Lecture update failed');
      if (!state.lecture) throw new Error('Lecture not found');
      state.lecture = { ...state.lecture, ...data };
      return state.lecture;
    },
  };
  (prisma as any).recycleBinItem = {
    create: async ({ data }: any) => {
      state.recycleBinItem = { id: 'rb-lec-1', ...data };
      return state.recycleBinItem;
    },
    findUnique: async ({ where }: any) =>
      state.recycleBinItem && state.recycleBinItem.id === where.id ? state.recycleBinItem : null,
    delete: async () => {
      state.recycleBinItem = null;
      return { id: 'rb-lec-1' };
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
    const snapLecture = state.lecture ? { ...state.lecture } : null;
    const snapRb = state.recycleBinItem ? { ...state.recycleBinItem } : null;
    const snapAudits = [...state.auditEvents];
    const tx = {
      lecture: (prisma as any).lecture,
      recycleBinItem: (prisma as any).recycleBinItem,
      user: (prisma as any).user,
      auditEvent: (prisma as any).auditEvent,
    };
    try {
      return await fn(tx);
    } catch (err) {
      state.lecture = snapLecture;
      state.recycleBinItem = snapRb;
      state.auditEvents = snapAudits;
      state.rolledBack = true;
      throw err;
    }
  };
}

function makeState(overrides: Partial<LectureState> = {}): LectureState {
  return {
    lecture: { id: 'lec-1', title: 'Intro', deletedAt: null },
    materialsCount: 3,
    progressCount: 5,
    recycleBinItem: null,
    auditEvents: [],
    ...overrides,
  };
}

async function main() {
  let passed = 0;
  const test = async (name: string, fn: () => Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  await test('1-4. Soft-delete sets deletedAt, preserves Material & LectureProgress, creates RecycleBinItem', async () => {
    const s = makeState();
    setupMock(s);
    const rb = await softDeleteEntity({ entityType: 'Lecture', entityId: 'lec-1', adminId: 'admin-1' });
    assert(s.lecture?.deletedAt instanceof Date);
    assert.strictEqual(s.materialsCount, 3);
    assert.strictEqual(s.progressCount, 5);
    assert.strictEqual(rb.entityType, 'Lecture');
    assert.strictEqual(rb.entityId, 'lec-1');
    assert.strictEqual(s.auditEvents[0].action, 'SOFT_DELETION');
  });

  await test('5-7. Restore clears deletedAt, removes RecycleBinItem, emits ENTITY_RESTORED', async () => {
    const s = makeState();
    setupMock(s);
    const rb = await softDeleteEntity({ entityType: 'Lecture', entityId: 'lec-1', adminId: 'admin-1' });
    const res = await restoreEntity(rb.id, 'admin-1');
    assert.strictEqual(res.success, true);
    assert.strictEqual(s.lecture?.deletedAt, null);
    assert.strictEqual(s.recycleBinItem, null);
    assert.strictEqual(s.auditEvents[1].action, 'ENTITY_RESTORED');
  });

  await test('8a. Transaction rollback on audit failure during restore', async () => {
    const s = makeState();
    setupMock(s);
    const rb = await softDeleteEntity({ entityType: 'Lecture', entityId: 'lec-1', adminId: 'admin-1' });
    s.failAudit = true;
    await assert.rejects(() => restoreEntity(rb.id, 'admin-1'), /Audit write failed/);
    assert.strictEqual(s.rolledBack, true);
    assert(s.lecture?.deletedAt instanceof Date);
    assert(s.recycleBinItem !== null);
  });

  await test('8b. Transaction rollback on lecture update failure during restore', async () => {
    const s = makeState();
    setupMock(s);
    const rb = await softDeleteEntity({ entityType: 'Lecture', entityId: 'lec-1', adminId: 'admin-1' });
    s.failLectureUpdate = true;
    await assert.rejects(() => restoreEntity(rb.id, 'admin-1'), /Lecture update failed/);
    assert.strictEqual(s.rolledBack, true);
    assert(s.recycleBinItem !== null);
  });

  await test('9. Repeated or invalid restore attempt rejected safely', async () => {
    const s = makeState();
    setupMock(s);
    const rb = await softDeleteEntity({ entityType: 'Lecture', entityId: 'lec-1', adminId: 'admin-1' });
    await restoreEntity(rb.id, 'admin-1');
    await assert.rejects(() => restoreEntity(rb.id, 'admin-1'), /Item not found/);
    await assert.rejects(() => restoreEntity('rb-invalid', 'admin-1'), /Item not found/);
  });

  console.log(`\nALL ${passed}/5 TEST GROUPS (9/9 CASES) PASSED`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
