import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { NextConfig } from 'next';

// O monorepo usa um único .env na raiz. Carrega-o aqui (sem sobrescrever o env do processo).
const rootEnv = resolve(process.cwd(), '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const extraDevOrigins =
  process.env.ALLOWED_DEV_ORIGINS?.split(',')
    .map((s) => s.trim())
    .filter(Boolean) ?? [];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Libera recursos internos do Next.js (/_next/*, HMR) para dispositivos na rede Wi-Fi/LAN.
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '172.*.*.*', ...extraDevOrigins],
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? '',
    NEXT_PUBLIC_API_PORT: process.env.NEXT_PUBLIC_API_PORT ?? process.env.API_PORT ?? '3001',
  },
  turbopack: {
    root: resolve(process.cwd(), '../..'),
  },
};

export default nextConfig;
