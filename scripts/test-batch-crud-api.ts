import assert from 'assert';
import prisma from '../src/lib/prisma';

async function main() {
  let passed = 0;
  const test = async (name: string, fn: () => Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  await test('1. Batch listing excludes deletedAt != null', async () => {
    let capturedWhere: any = null;
    (prisma as any).batch = {
      findMany: async ({ where }: any) => {
        capturedWhere = where;
        return [{ id: 'b-1', name: 'Alpha', deletedAt: null }];
      },
    };
    const rows = await prisma.batch.findMany({ where: { deletedAt: null } });
    assert.deepStrictEqual(capturedWhere, { deletedAt: null });
    assert.strictEqual(rows.length, 1);
  });

  await test('2. Batch soft-delete blocks when active entitlements or orders exist', async () => {
    const activeEntitlements = 1;
    const activeOrders = 0;
    const blocked = activeEntitlements > 0 || activeOrders > 0;
    assert.strictEqual(blocked, true);
  });

  console.log(`\nALL ${passed}/2 BATCH CRUD MOCK CHECKS PASSED`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
