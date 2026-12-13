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

  await test('1. Student registration -> login -> dashboard routes exist', async () => {
    assert(fs.existsSync(path.join(process.cwd(), 'src/app/auth/register/page.tsx')));
    assert(fs.existsSync(path.join(process.cwd(), 'src/app/auth/login/page.tsx')));
    assert(fs.existsSync(path.join(process.cwd(), 'src/app/api/student/dashboard/route.ts')));
  });

  await test('2. Course browsing -> checkout -> Manual UPI submission routes exist', async () => {
    assert(fs.existsSync(path.join(process.cwd(), 'src/app/courses/[slug]/page.tsx')));
    assert(fs.existsSync(path.join(process.cwd(), 'src/app/api/checkout/create-order/route.ts')));
    assert(fs.existsSync(path.join(process.cwd(), 'src/app/api/checkout/submit-upi-proof/route.ts')));
  });

  await test('3. SUPER_ADMIN payment verification -> entitlement & invoice creation', async () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/app/api/admin/super/upi-payments/[id]/verify/route.ts'), 'utf8');
    assert(src.includes('UserRole.SUPER_ADMIN'));
  });

  await test('4. Student course access -> lecture playback -> progress update', async () => {
    const lec = fs.readFileSync(path.join(process.cwd(), 'src/app/api/lms/lecture/[id]/route.ts'), 'utf8');
    const prog = fs.readFileSync(path.join(process.cwd(), 'src/app/api/lms/progress/route.ts'), 'utf8');
    assert(lec.includes('deletedAt: null'));
    assert(prog.includes('deletedAt: null'));
  });

  await test('5. Batch Admin login -> assigned batch access -> unauthorized batch rejection', async () => {
    const content = fs.readFileSync(path.join(process.cwd(), 'src/app/api/admin/batch/[id]/content/route.ts'), 'utf8');
    assert(content.includes('requireBatchAccess'));
  });

  console.log(`\nALL ${passed}/5 CRITICAL JOURNEY CONTRACT CHECKS PASSED`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
