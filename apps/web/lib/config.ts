import path from 'node:path';
import { findRepoRoot, getConfig, loadEnv, type AppConfig } from '@payperpage/core';

/** Resolve the monorepo root from the Next.js working directory (apps/web). */
export function repoRoot(): string {
  return findRepoRoot(process.cwd());
}

/** Load `<repoRoot>/.env` and return the validated app config. */
export function serverConfig(): AppConfig {
  const root = repoRoot();
  loadEnv(root);
  return getConfig(process.env, root);
}

export function articlesDir(): string {
  return path.join(repoRoot(), 'content', 'articles');
}
