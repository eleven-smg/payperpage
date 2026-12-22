#!/usr/bin/env node
/**
 * Reset the local store. By default this clears receipts, views and replay
 * guards but keeps (re-seeds) the article catalog. Use `--all` to wipe
 * everything, then re-run `pnpm run seed`.
 *
 *   pnpm run reset         # clear receipts/views, re-seed articles
 *   pnpm run reset --all   # wipe the store entirely
 */
import path from 'node:path';
import { FileStore, getConfig, loadArticlesFromDir, loadEnv } from '@payperpage/core';
import { repoRoot } from './lib/env.js';

function main(): void {
  const root = repoRoot();
  loadEnv(root);
  const cfg = getConfig(process.env, root);
  const store = new FileStore(cfg.storeFile);
  const wipeAll = process.argv.includes('--all');

  if (wipeAll) {
    store.reset();
    console.log(`Wiped store ${cfg.storeFile} (articles + receipts + views). Run \`pnpm run seed\` to re-seed.`);
    return;
  }

  const had = store.getData().receipts.length;
  store.reset();
  const articles = loadArticlesFromDir(path.join(root, 'content', 'articles'));
  store.setArticles(articles);
  console.log(
    `Reset store ${cfg.storeFile}: cleared ${had} receipt(s)/views/replay-guards, re-seeded ${articles.length} articles.`,
  );
}

main();