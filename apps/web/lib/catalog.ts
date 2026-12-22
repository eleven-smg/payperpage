import { loadArticlesFromDir, type ArticleRecord } from '@payperpage/core';
import { articlesDir } from './config';

/** Load the demo blog catalog from `content/articles/*.md` (server-side only). */
export function getCatalog(): ArticleRecord[] {
  return loadArticlesFromDir(articlesDir());
}

export function getArticleBySlug(slug: string): ArticleRecord | undefined {
  return getCatalog().find((a) => a.slug === slug);
}

export function getArticleById(id: string): ArticleRecord | undefined {
  return getCatalog().find((a) => a.id === id);
}

export function articleMeta(a: ArticleRecord) {
  const words = a.body.split(/\s+/).filter(Boolean).length;
  return {
    id: a.id,
    slug: a.slug,
    title: a.title,
    dek: a.dek,
    author: a.author,
    priceMicro: a.priceMicro,
    tags: a.tags,
    publishedAt: a.publishedAt,
    previewChars: a.previewChars,
    agentSummary: a.agentSummary,
    wordCount: words,
    readMinutes: Math.max(1, Math.round(words / 220)),
  };
}
