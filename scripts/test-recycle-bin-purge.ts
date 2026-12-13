import assert from 'assert';
import prisma from '../src/lib/prisma';
import { purgeRecycleBinItem } from '../src/lib/services/recycleBinService';

type MockState = {
  lockedIds: Array<{ id: string }>;
  item: any | null;
  orderCount: number;
  entitlementCount: number;
  deletedLectures: string[];
  deletedCourses: string[];
  deletedBatches: string[];
  deletedRecycleBinIds: string[];
  auditEvents: any[];
  failAudit?: boolean;
  failEntityDelete?: boolean;
  rolledBack?: boolean;
};

function setupMockTx(state: MockState) {
  (prisma as any).$transaction = async (fn: (tx: any) => Promise<any>) => {
    const snapshot = {
      deletedLectures: [...state.deletedLectures],
      deletedCourses: [...state.deletedCourses],
      deletedBatches: [...state.deletedBatches],
      deletedRecycleBinIds: [...state.deletedRecycleBinIds],
      auditEvents: [...state.auditEvents],
    };

    const tx = {
      $queryRaw: async () => state.lockedIds,
      recycleBinItem: {
        findUnique: async () => state.item,
        delete: async ({ where }: any) => {
          state.deletedRecycleBinIds.push(where.id);
          return { id: where.id };
        },
      },
      lecture: {
        delete: async ({ where }: any) => {
          if (state.failEntityDelete) throw new Error('Entity delete failed');
          state.deletedLectures.push(where.id);
          return { id: where.id };
        },
      },
      course: {
        delete: async ({ where }: any) => {
          if (state.failEntityDelete) throw new Error('Entity delete failed');
          state.deletedCourses.push(where.id);
          return { id: where.id };
        },
      },
      batch: {
        delete: async ({ where }: any) => {
          if (state.failEntityDelete) throw new Error('Entity delete failed');
          state.deletedBatches.push(where.id);
          return { id: where.id };
        },
      },
      order: { count: async () => state.orderCount },
      entitlement: { count: async () => state.entitlementCount },
      user: {
        findUnique: async () => ({ id: 'admin-1', role: 'SUPER_ADMIN', isActive: true, deletedAt: null }),
      },
      auditEvent: {
        create: async ({ data }: any) => {
          if (state.failAudit) throw new Error('Audit write failed');
          state.auditEvents.push(data);
          return { id: 'audit-1', ...data };
        },
      },
    };

    try {
      return await fn(tx);
    } catch (err) {
      state.deletedLectures = snapshot.deletedLectures;
      state.deletedCourses = snapshot.deletedCourses;
      state.deletedBatches = snapshot.deletedBatches;
      state.deletedRecycleBinIds = snapshot.deletedRecycleBinIds;
      state.auditEvents = snapshot.auditEvents;
      state.rolledBack = true;
      throw err;
    }
  };
}

function makeState(overrides: Partial<MockState> = {}): MockState {
  return {
    lockedIds: [{ id: 'rb-1' }],
    item: {
      id: 'rb-1',
      entityType: 'Lecture',
      entityId: 'ent-1',
      snapshot: '{"id":"ent-1"}',
      expiresAt: new Date(Date.now() - 1000),
    },
    orderCount: 0,
    entitlementCount: 0,
    deletedLectures: [],
    deletedCourses: [],
    deletedBatches: [],
    deletedRecycleBinIds: [],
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

  await test('1. Reject purge before expiresAt with no deletion or audit event', async () => {
    const s = makeState({
      item: {
        id: 'rb-1',
        entityType: 'Lecture',
        entityId: 'ent-1',
        snapshot: '{}',
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    setupMockTx(s);
    await assert.rejects(() => purgeRecycleBinItem('rb-1', 'admin-1'), /Retention Policy Violation/);
    assert.strictEqual(s.deletedLectures.length, 0);
    assert.strictEqual(s.auditEvents.length, 0);
  });

  await test('2. Reject missing RecycleBinItem (lock empty)', async () => {
    const s = makeState({ lockedIds: [], item: null });
    setupMockTx(s);
    await assert.rejects(() => purgeRecycleBinItem('rb-missing', 'admin-1'), /Item not found/);
  });

  await test('3. Expired Lecture physically deleted, PERMANENT_DELETION emitted, RecycleBinItem removed', async () => {
    const s = makeState();
    setupMockTx(s);
    const res = await purgeRecycleBinItem('rb-1', 'admin-1');
    assert.deepStrictEqual(res, { success: true, entityRetained: false });
    assert.deepStrictEqual(s.deletedLectures, ['ent-1']);
    assert.deepStrictEqual(s.deletedRecycleBinIds, ['rb-1']);
    assert.strictEqual(s.auditEvents[0].action, 'PERMANENT_DELETION');
  });

  await test('4a. Expired Course with 0 Orders & 0 Entitlements physically deleted', async () => {
    const s = makeState({ item: { id: 'rb-1', entityType: 'Course', entityId: 'c-1', snapshot: '{}', expiresAt: new Date(Date.now() - 1000) } });
    setupMockTx(s);
    const res = await purgeRecycleBinItem('rb-1', 'admin-1');
    assert.strictEqual(res.entityRetained, false);
    assert.deepStrictEqual(s.deletedCourses, ['c-1']);
    assert.strictEqual(s.auditEvents[0].action, 'PERMANENT_DELETION');
  });

  await test('4b. Expired Course with Orders retained & RECYCLE_BIN_PURGED_ENTITY_RETAINED emitted', async () => {
    const s = makeState({ orderCount: 1, item: { id: 'rb-1', entityType: 'Course', entityId: 'c-1', snapshot: '{"id":"c-1"}', expiresAt: new Date(Date.now() - 1000) } });
    setupMockTx(s);
    const res = await purgeRecycleBinItem('rb-1', 'admin-1');
    assert.strictEqual(res.entityRetained, true);
    assert.strictEqual(s.deletedCourses.length, 0);
    assert.strictEqual(s.auditEvents[0].action, 'RECYCLE_BIN_PURGED_ENTITY_RETAINED');
    const newVals = typeof s.auditEvents[0].newValues === 'string'
      ? JSON.parse(s.auditEvents[0].newValues)
      : s.auditEvents[0].newValues;
    assert.strictEqual(newVals.entityRetained, true);
    assert.strictEqual(newVals.reason, 'HISTORICAL_ORDER_OR_ENTITLEMENT_DEPENDENCY');
  });

  await test('4c. Expired Course with Entitlements retained', async () => {
    const s = makeState({ entitlementCount: 2, item: { id: 'rb-1', entityType: 'Course', entityId: 'c-1', snapshot: '{}', expiresAt: new Date(Date.now() - 1000) } });
    setupMockTx(s);
    const res = await purgeRecycleBinItem('rb-1', 'admin-1');
    assert.strictEqual(res.entityRetained, true);
    assert.strictEqual(s.deletedCourses.length, 0);
    assert.strictEqual(s.auditEvents[0].action, 'RECYCLE_BIN_PURGED_ENTITY_RETAINED');
  });

  await test('5. Expired Batch: 0 deps deleted; Orders or Entitlements retained', async () => {
    const s0 = makeState({ item: { id: 'rb-1', entityType: 'Batch', entityId: 'b-1', snapshot: '{}', expiresAt: new Date(Date.now() - 1000) } });
    setupMockTx(s0);
    assert.strictEqual((await purgeRecycleBinItem('rb-1', 'admin-1')).entityRetained, false);
    assert.deepStrictEqual(s0.deletedBatches, ['b-1']);

    const s1 = makeState({ orderCount: 1, item: { id: 'rb-1', entityType: 'Batch', entityId: 'b-1', snapshot: '{}', expiresAt: new Date(Date.now() - 1000) } });
    setupMockTx(s1);
    assert.strictEqual((await purgeRecycleBinItem('rb-1', 'admin-1')).entityRetained, true);
    assert.strictEqual(s1.deletedBatches.length, 0);
    assert.strictEqual(s1.auditEvents[0].action, 'RECYCLE_BIN_PURGED_ENTITY_RETAINED');
  });

  await test('6. Audit logging failure rolls back transaction', async () => {
    const s = makeState({ failAudit: true });
    setupMockTx(s);
    await assert.rejects(() => purgeRecycleBinItem('rb-1', 'admin-1'), /Audit write failed/);
    assert.strictEqual(s.rolledBack, true);
    assert.strictEqual(s.deletedLectures.length, 0);
    assert.strictEqual(s.deletedRecycleBinIds.length, 0);
  });

  await test('7. Entity deletion failure rolls back transaction', async () => {
    const s = makeState({ failEntityDelete: true });
    setupMockTx(s);
    await assert.rejects(() => purgeRecycleBinItem('rb-1', 'admin-1'), /Entity delete failed/);
    assert.strictEqual(s.rolledBack, true);
    assert.strictEqual(s.auditEvents.length, 0);
    assert.strictEqual(s.deletedRecycleBinIds.length, 0);
  });

  console.log(`\nALL ${passed}/9 TESTS PASSED`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
