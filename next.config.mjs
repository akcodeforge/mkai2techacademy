import fs from 'fs';
import path from 'path';

function ensureDirectoriesExist() {
  const baseDir = path.resolve(process.cwd(), 'src/app');
  if (!fs.existsSync(baseDir)) return;

  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const fullPath = path.join(currentDir, entry.name);
        const relPath = path.relative(baseDir, fullPath);

        const serverPath = path.resolve(process.cwd(), '.next/server/app', relPath);
        const clientPath = path.resolve(process.cwd(), '.next/static/chunks/app', relPath);
        const typesPath = path.resolve(process.cwd(), '.next/types/app', relPath);

        fs.mkdirSync(serverPath, { recursive: true });
        fs.mkdirSync(clientPath, { recursive: true });
        fs.mkdirSync(typesPath, { recursive: true });

        walk(fullPath);
      }
    }
  }

  // Pre-create base paths
  fs.mkdirSync(path.resolve(process.cwd(), '.next/server/app'), { recursive: true });
  fs.mkdirSync(path.resolve(process.cwd(), '.next/static/chunks/app'), { recursive: true });
  fs.mkdirSync(path.resolve(process.cwd(), '.next/types/app'), { recursive: true });

  walk(baseDir);
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    domains: ['lh3.googleusercontent.com', 'images.unsplash.com'],
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  webpack: (config) => {
    config.parallelism = 1;

    // Run directory creation synchronously during webpack setup and emit hooks
    ensureDirectoriesExist();

    config.plugins.push({
      apply(compiler) {
        compiler.hooks.beforeCompile.tap('EnsureDirsBeforeCompile', () => {
          ensureDirectoriesExist();
        });
        compiler.hooks.emit.tap('EnsureDirsBeforeEmit', () => {
          ensureDirectoriesExist();
        });
      },
    });

    return config;
  },
};

export default nextConfig;
