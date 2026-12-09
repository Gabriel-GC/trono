import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * Carrega o `.env` da raiz do monorepo (procurando para cima a partir do cwd).
 * Variáveis já presentes em `process.env` têm prioridade (produção/CI).
 */
export function loadRootEnv(startDir: string = process.cwd()): string | null {
  let dir = resolve(startDir);
  for (;;) {
    const candidate = join(dir, '.env');
    if (existsSync(candidate)) {
      process.loadEnvFile(candidate);
      return candidate;
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
