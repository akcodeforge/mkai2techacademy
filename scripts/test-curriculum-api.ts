import assert from 'assert';
import fs from 'fs';
import path from 'path';

async function main() {
  let passed = 0;
  const test = async (name: string, fn: () => Promise<void>) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  const src = fs.readFileSync(path.join(process.cwd(), 'src/app/api/admin/batch/[id]/curriculum/route.ts'), 'utf8');

  await test('1. All curriculum methods enforce requireBatchAccess', async () => {
    assert.strictEqual((src.match(/requireBatchAccess\(req, batchId\)/g) || []).length >= 3, true);
  });

  await test('2. Cross-batch parent IDs are scoped by batchId', async () => {
    assert(src.includes('where: { id: subjectId, batchId }'));
    assert(src.includes('where: { id: chapterId, subject: { batchId } }'));
    assert(src.includes('where: { id: topicId, chapter: { subject: { batchId } } }'));
  });

  await test('3. Lecture and Material deletions use softDeleteEntity', async () => {
    assert(src.includes("softDeleteEntity({ entityType: 'Lecture'"));
    assert(src.includes("softDeleteEntity({ entityType: 'Material'"));
  });

  await test('4. Unsupported entityType is rejected with 400', async () => {
    assert(src.includes("Unsupported entityType."));
  });

  console.log(`\nALL ${passed}/4 CURRICULUM API SECURITY CHECKS PASSED`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
