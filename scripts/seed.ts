#!/usr/bin/env node
/**
 * Seed (or re-seed) the article catalog into the local store from
 * `content/articles/*.md`. Preserves existing receipts/views.
 *
 *   pnpm run seed
 */
import path from 'node:path';
import { FileStore, getConfig, loadArticlesFromDir, loadEnv } from '@payperpage/core';
import { repoRoot } from './lib/env.js';

function main(): void {
  const root = repoRoot();
  loadEnv(root);
  const cfg = getConfig(process.env, root);
  const dir = path.join(root, 'content', 'articles');
  const articles = loadArticlesFromDir(dir);
  if (articles.length === 0) {
    console.error(`No articles found in ${dir}`);
    process.exit(1);
  }
  const store = new FileStore(cfg.storeFile);
  store.setArticles(articles);
  console.log(`Seeded ${articles.length} articles into ${cfg.storeFile}:`);
  for (const a of articles) {
    console.log(`  - ${a.slug}  (${a.priceMicro} atomic)`);
  }
}

main();