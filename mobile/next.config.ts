import os from 'node:os';
import type { NextConfig } from 'next';

const apiOrigin = (
  process.env.NEXT_PUBLIC_RMS_API_ORIGIN ?? 'http://127.0.0.1:8000'
).replace(/\/$/, '');

function getLocalLanHostnames(): string[] {
  const hosts = new Set<string>(['localhost', '127.0.0.1']);
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        hosts.add(entry.address);
      }
    }
  }
  for (const extra of (process.env.ALLOWED_DEV_ORIGINS ?? '').split(',')) {
    const trimmed = extra.trim();
    if (trimmed) hosts.add(trimmed);
  }
  return [...hosts];
}

// Set to /tablet when nginx serves the app under a path; empty when it runs on its own port.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

const nextConfig: NextConfig = {
  ...(basePath ? { basePath } : {}),
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' as const } : {}),
  allowedDevOrigins: getLocalLanHostnames(),
  images: {
    unoptimized: true,
  },
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiOrigin}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
