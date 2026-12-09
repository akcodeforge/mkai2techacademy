const { spawn } = require('child_process');
const http = require('http');

const routes = [
  { path: '/', name: 'Homepage (All 9 PRD Sections)' },
  { path: '/courses', name: 'Courses Directory' },
  { path: '/courses?category=web-development-designing&price=under_5k', name: 'Courses Directory Filtered' },
  { path: '/courses/full-stack-web-development-mastery', name: 'Course Detail View' },
  { path: '/batches', name: 'Batches Directory' },
  { path: '/batches?exam=JEE+Advanced+2027', name: 'Batches Directory Filtered' },
  { path: '/batches/jee-master-batch-2027', name: 'Batch Detail View' },
  { path: '/faculty', name: 'Faculty Cards Page (Cards Only)' },
  { path: '/about-us', name: 'About Us Page (Established 2024)' },
  { path: '/contact-us', name: 'Contact Us Page (Desk Info)' },
  { path: '/free-learning', name: 'Free Learning Page (Login Gate)' },
  { path: '/policies/privacy', name: 'Privacy Policy (DPDP 2023)' },
  { path: '/policies/terms', name: 'Terms of Service (View-Only)' },
  { path: '/policies/refund-cancellation', name: 'Refund Policy (14d/<20%)' },
  { path: '/api/public/courses', name: 'Public Courses API' },
  { path: '/api/public/batches', name: 'Public Batches API' },
  { path: '/api/public/cms', name: 'Public CMS Aggregator API' },
  { path: '/api/admin/super/settings', name: 'Super Admin Settings API (Unauthorized Access Check)' },
];

console.log('===============================================================');
console.log('   M KAN² TECH ACADEMY — LIVE HTTP ROUTE & VIEW AUDIT');
console.log('===============================================================\n');

console.log('Starting Next.js server on http://127.0.0.1:3005...');
const server = spawn('node', ['node_modules/next/dist/bin/next', 'dev', '-H', '127.0.0.1', '-p', '3005'], {
  stdio: 'pipe',
  shell: true,
});

server.stdout.on('data', (d) => {
  const msg = d.toString();
  if (msg.includes('Ready in') || msg.includes('started server on') || msg.includes('compiled') || msg.includes('Local:')) {
    process.stdout.write('  \x1b[36m[Next.js Server]\x1b[0m ' + msg.trim() + '\n');
  }
});

server.stderr.on('data', (d) => {
  process.stderr.write('  \x1b[33m[Next.js Notice]\x1b[0m ' + d.toString().trim() + '\n');
});

function fetchRoute(path, userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Desktop') {
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port: 3005,
        path,
        headers: {
          'User-Agent': userAgent,
        },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ statusCode: res.statusCode, body, headers: res.headers }));
      }
    );
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('Timeout after 60s')));
  });
}

async function runAudit() {
  // Wait for server ready
  let ready = false;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const res = await fetchRoute('/api/public/cms');
      if (res && res.statusCode === 200) {
        ready = true;
        break;
      }
    } catch (err) {
      console.log('Ping check ' + i + ' error:', err.message);
    }
  }

  if (!ready) {
    console.error('✘ Server failed to become ready in 30 seconds.');
    server.kill('SIGINT');
    process.exit(1);
  }

  let passed = 0;
  let failed = 0;

  for (const r of routes) {
    try {
      // Test desktop
      const desktopRes = await fetchRoute(r.path, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Desktop');
      // Test mobile
      const mobileRes = await fetchRoute(r.path, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile');

      const expectedCode = r.path.includes('/admin/super') ? 401 : 200;
      const ok = desktopRes.statusCode === expectedCode && mobileRes.statusCode === expectedCode;

      if (ok) {
        console.log(`  \x1b[32m✔ HTTP ${desktopRes.statusCode}:\x1b[0m ${r.name} -> ${r.path} (Desktop & Mobile verified)`);
        passed++;
      } else {
        console.error(`  \x1b[31m✘ HTTP ERROR (Desktop: ${desktopRes.statusCode}, Mobile: ${mobileRes.statusCode}):\x1b[0m ${r.name} -> ${r.path}`);
        failed++;
      }
    } catch (err) {
      console.error(`  \x1b[31m✘ EXCEPTION:\x1b[0m ${r.name} -> ${r.path} (${err.message})`);
      failed++;
    }
  }

  console.log('\n===============================================================');
  console.log(`LIVE ROUTE AUDIT COMPLETE: ${passed} PASSED, ${failed} FAILED`);
  console.log('===============================================================\n');

  server.kill('SIGINT');
  process.exit(failed > 0 ? 1 : 0);
}

runAudit();
