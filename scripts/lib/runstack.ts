import { spawn, type ChildProcess } from 'node:child_process';
import { getConfig, loadEnv, type AppConfig } from '@payperpage/core';
import { repoRoot } from './env.js';

export interface StackHandle {
  cfg: AppConfig;
  stop: () => void;
  children: ChildProcess[];
}

/** Kill a child and (best-effort) its whole tree. */
function killChild(child: ChildProcess): void {
  if (!child.pid || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-child.pid);
    }
  } catch {
    try {
      child.kill();
    } catch {
      /* already gone */
    }
  }
}

function pipe(child: ChildProcess, name: string, onError = false): void {
  const stream = onError ? child.stderr : child.stdout;
  stream?.on('data', (chunk: Buffer) => {
    const text = chunk.toString();
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const out = onError ? console.error : console.log;
      out(`[${name}] ${line}`);
    }
  });
}

async function waitForUrl(url: string, timeoutMs: number, label: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastErr = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok || res.status < 500) return;
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  throw new Error(`${label} did not become ready at ${url} (${lastErr})`);
}

export interface StartStackOptions {
  /** Wait for the verifier /health and the web root before resolving. */
  waitHealthy?: boolean;
  readyTimeoutMs?: number;
}

/**
 * Boot the verifier (Express facilitator) and the demo blog (Next.js) together.
 * Returns once both are listening (optionally health-checked). Call `stop()` to
 * tear both down.
 */
export async function startStack(opts: StartStackOptions = {}): Promise<StackHandle> {
  const { waitHealthy = true, readyTimeoutMs = 90_000 } = opts;
  const root = repoRoot();
  loadEnv(root);
  const cfg = getConfig(process.env, root);

  const children: ChildProcess[] = [];
  const spawnOne = (name: string, cmd: string): ChildProcess => {
    const child = spawn(cmd, {
      cwd: root,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
      env: process.env,
    });
    children.push(child);
    pipe(child, name);
    pipe(child, name, true);
    child.on('exit', (code) => {
      console.log(`[${name}] exited with code ${code}`);
    });
    return child;
  };

  console.log('▶ starting verifier (x402 facilitator + receipts API)…');
  spawnOne('verifier', 'pnpm --filter @payperpage/verifier dev');
  console.log('▶ starting demo blog (Next.js)…');
  spawnOne('web', 'pnpm --filter @payperpage/web dev');

  const stop = (): void => {
    for (const child of children) killChild(child);
  };

  if (waitHealthy) {
    await waitForUrl(`${cfg.verifierUrl.replace(/\/+$/, '')}/health`, readyTimeoutMs, 'verifier');
    console.log(`✓ verifier ready at ${cfg.verifierUrl}`);
    await waitForUrl(cfg.webUrl.replace(/\/+$/, ''), readyTimeoutMs, 'web');
    console.log(`✓ web ready at ${cfg.webUrl}`);
  }

  return { cfg, stop, children };
}

/** Graceful Ctrl+C handling: stop the stack and exit. */
export function onShutdown(stop: () => void): void {
  const handler = (): void => {
    console.log('\n▶ shutting down…');
    stop();
    setTimeout(() => process.exit(0), 800);
  };
  process.on('SIGINT', handler);
  process.on('SIGTERM', handler);
}