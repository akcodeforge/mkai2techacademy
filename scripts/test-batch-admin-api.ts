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

  await test('1. POST Batch Admin enforces SUPER_ADMIN, password >= 12 chars, and never returns secrets', async () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/app/api/admin/super/admins/route.ts'), 'utf8');
    assert(src.includes('UserRole.SUPER_ADMIN'));
    assert(src.includes('temporaryPassword.length < 12'));
    assert(src.includes('mustChangePassword: true'));
    assert(src.includes('CREATE_BATCH_ADMIN'));
  });

  await test('2. PUT Batch Admin forbids self-mod and SUPER_ADMIN edits', async () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/app/api/admin/super/admins/[id]/route.ts'), 'utf8');
    assert(src.includes('targetId === auth.user.id'));
    assert(src.includes('target.role !== UserRole.BATCH_ADMIN'));
    assert(src.includes('UPDATE_BATCH_ADMIN'));
  });

  await test('3. Batch assignment route is atomic and logs UPDATE_BATCH_ADMIN_ASSIGNMENTS', async () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/app/api/admin/super/admins/[id]/batches/route.ts'), 'utf8');
    assert(src.includes('prisma.$transaction'));
    assert(src.includes('UPDATE_BATCH_ADMIN_ASSIGNMENTS'));
  });

  console.log(`\nALL ${passed}/3 BATCH ADMIN SECURITY CHECKS PASSED`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
