const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const path = require('path');
const fs = require('fs');

const ARTIFACT_DIR = path.resolve('C:/Users/ashut/.gemini/antigravity/brain/ed850d77-7ad1-42f5-95b1-23bafd120eb4');
const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

function getFreePort() {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function waitForServer(port, timeoutMs = 25000) {
  const startTime = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(`http://127.0.0.1:${port}/`, (res) => {
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - startTime > timeoutMs) {
          reject(new Error('Server start timed out'));
        } else {
          setTimeout(check, 500);
        }
      });
    };
    check();
  });
}

function captureScreenshot(edgePath, url, outputPath) {
  return new Promise((resolve) => {
    const args = [
      '--headless',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--window-size=1280,850',
      `--screenshot=${outputPath}`,
      url,
    ];

    const proc = spawn(edgePath, args);
    proc.on('close', (code) => {
      if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
        console.log(`  ✔ Captured: ${path.basename(outputPath)} (${fs.statSync(outputPath).size} bytes)`);
      } else {
        console.error(`  ✖ Failed capturing: ${url} (Exit code: ${code})`);
      }
      resolve();
    });
  });
}

async function main() {
  const port = await getFreePort();
  console.log(`Selected free port ${port} for Next.js production server...`);

  const server = spawn('cmd.exe', ['/c', `pnpm exec next start -p ${port} -H 127.0.0.1`], {
    stdio: 'pipe',
  });

  server.stdout.on('data', (d) => process.stdout.write(d.toString()));
  server.stderr.on('data', (d) => process.stderr.write(d.toString()));

  const routesToCapture = [
    { name: 'screenshot-admin-analytics.png', url: `http://127.0.0.1:${port}/admin/analytics` },
    { name: 'screenshot-admin-tickets.png', url: `http://127.0.0.1:${port}/admin/tickets` },
    { name: 'screenshot-admin-certificates.png', url: `http://127.0.0.1:${port}/admin/certificates` },
    { name: 'screenshot-admin-exports.png', url: `http://127.0.0.1:${port}/admin/exports` },
    { name: 'screenshot-admin-recycle-bin.png', url: `http://127.0.0.1:${port}/admin/recycle-bin` },
    { name: 'screenshot-student-certificates.png', url: `http://127.0.0.1:${port}/student/certificates` },
    { name: 'screenshot-student-notifications.png', url: `http://127.0.0.1:${port}/student/notifications` },
    { name: 'screenshot-student-profile.png', url: `http://127.0.0.1:${port}/student/profile` },
  ];

  try {
    await waitForServer(port);
    console.log(`\nNext.js production server ready on http://localhost:${port}. Capturing screenshots...`);

    for (const item of routesToCapture) {
      const outputPath = path.join(ARTIFACT_DIR, item.name);
      await captureScreenshot(EDGE_PATH, item.url, outputPath);
    }
    console.log('\nAll interface screenshots captured successfully in artifact directory!');
  } catch (err) {
    console.error('Screenshot capture failed:', err);
  } finally {
    console.log('Terminating Next.js server...');
    spawn('taskkill', ['/pid', String(server.pid), '/f', '/t'], { stdio: 'ignore' });
  }
}

main();
