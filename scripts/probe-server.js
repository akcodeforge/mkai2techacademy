const { spawn } = require('child_process');
const http = require('http');

console.log('Spawning Next.js development server on port 3000 (0.0.0.0)...');
const server = spawn('node', ['node_modules/next/dist/bin/next', 'dev', '-H', '0.0.0.0', '-p', '3000'], {
  stdio: 'pipe',
  shell: true,
});

server.stdout.on('data', (d) => process.stdout.write(d.toString()));
server.stderr.on('data', (d) => process.stderr.write(d.toString()));

async function probe() {
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      await new Promise((resolve, reject) => {
        const req = http.get('http://localhost:3000', (res) => {
          console.log(`\n✓ Server responded with HTTP status code: ${res.statusCode}`);
          resolve(true);
        });
        req.on('error', reject);
      });
      break;
    } catch {
      // wait and retry
    }
  }
  server.kill('SIGINT');
  process.exit(0);
}

probe();
