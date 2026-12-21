import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { decimalToMicro } from './money.js';
import type { ArticleRecord } from './store.js';

/**
 * Tiny front-matter parser for `content/articles/*.md`. Avoids a YAML dep:
 * `key: value` lines only, `tags` is comma separated.
 */
export function parseArticleMarkdown(raw: string, fallbackSlug: string): ArticleRecord {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`missing front-matter in ${fallbackSlug}`);
  const meta: Record<string, string> = {};
  for (const line of m[1]!.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    meta[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  const slug = meta.slug || fallbackSlug;
  const price = meta.price ?? '0.02';
  return {
    id: meta.id || slug,
    slug,
    title: meta.title || slug,
    dek: meta.dek || '',
    author: meta.author || 'PayPerPage Staff',
    body: m[2]!.trim(),
    priceMicro: /^\d+$/.test(price) && price.length > 4 ? price : decimalToMicro(price),
    tags: (meta.tags || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    publishedAt: meta.publishedAt || '2026-12-15',
    previewChars: Number.parseInt(meta.previewChars || '380', 10) || 380,
    agentSummary: meta.agentSummary || meta.dek || '',
  };
}

/** Load all `*.md` articles from a directory, sorted by publishedAt desc. */
export function loadArticlesFromDir(dir: string): ArticleRecord[] {
  const files = readdirSync(dir).filter((f) => f.endsWith('.md'));
  return files
    .map((f) => parseArticleMarkdown(readFileSync(path.join(dir, f), 'utf8'), f.replace(/\.md$/, '')))
    .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));
}
