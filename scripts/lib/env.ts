import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { findRepoRoot } from '@payperpage/core';

export interface EnvMap {
  [key: string]: string;
}

export function repoRoot(): string {
  return findRepoRoot(process.cwd());
}

export function envPath(): string {
  return path.join(repoRoot(), '.env');
}

/** Parse a `.env` file into a map (ignores comments/blank lines). */
export function parseEnv(text: string): EnvMap {
  const out: EnvMap = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    let value = trimmed.slice(idx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function readEnvFile(): EnvMap {
  const file = envPath();
  if (!existsSync(file)) return {};
  return parseEnv(readFileSync(file, 'utf8'));
}

/** Merge updates into `.env`, preserving unrelated lines and ordering. */
export function writeEnv(updates: EnvMap): void {
  const file = envPath();
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const lines = existing.split(/\r?\n/);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      out.push(line);
      continue;
    }
    const idx = trimmed.indexOf('=');
    const key = idx === -1 ? trimmed : trimmed.slice(0, idx).trim();
    if (key in updates) {
      out.push(`${key}=${updates[key]}`);
      seen.add(key);
    } else {
      out.push(line);
    }
  }
  for (const [key, value] of Object.entries(updates)) {
    if (!seen.has(key)) out.push(`${key}=${value}`);
  }
  writeFileSync(file, out.join('\n') + '\n', 'utf8');
}

export function hasEnv(): boolean {
  return existsSync(envPath());
}