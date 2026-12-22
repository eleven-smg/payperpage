#!/usr/bin/env node
import { AGENT_VERSION, fetchPaid, type FetchPaidOptions } from './client.js';

const HELP = `PayPerPage agent ${AGENT_VERSION} — pay-per-page reader for AI agents

USAGE
  payperpage fetch <url> [options]

OPTIONS
  --json                 Print the full machine-readable result as JSON
  --max-price <usd>      Refuse to pay more than this (default: 0.25 or PAYPERPAGE_MAX_PRICE_USD)
  --secret <S...>        Stellar secret key of the payer (default: AGENT_SECRET from env/.env)
  --kind <agent|human>   Client attribution header (default: agent)
  --user-agent <ua>      Override the User-Agent
  --quiet                With --json, only print JSON
  -h, --help             Show this help
  -v, --version          Show version

WHAT IT DOES
  1. GET <url>.
  2. If the server answers 402 Payment Required, read the x402 v2 challenge.
  3. Sign a TUSD (Test USDC (TUSD)) SAC transfer authorization entry for Stellar testnet.
  4. Retry with PAYMENT-SIGNATURE; the facilitator verifies and settles on-chain.
  5. Print the unlocked content and the settlement transaction hash.

EXAMPLES
  pnpm agent fetch http://localhost:3000/api/content/the-agentic-web-needs-micropayments
  pnpm agent fetch http://localhost:4000/express/content/stellar-x402-explained --json
  pnpm agent fetch <url> --max-price 0.05

ENV
  AGENT_SECRET               payer secret key (testnet only)
  PAYPERPAGE_MAX_PRICE_USD   default spend cap in USD (default 0.25)
`;

interface ParsedArgs {
  url?: string;
  json: boolean;
  help: boolean;
  version: boolean;
  quiet: boolean;
  options: FetchPaidOptions;
}

function parseFetchArgs(args: string[]): ParsedArgs | { error: string } {
  const parsed: ParsedArgs = { json: false, help: false, version: false, quiet: false, options: {} };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    const next = () => {
      const v = args[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}`);
      return v;
    };
    try {
      if (arg === '--json') parsed.json = true;
      else if (arg === '--quiet') parsed.quiet = true;
      else if (arg === '-h' || arg === '--help') parsed.help = true;
      else if (arg === '-v' || arg === '--version') parsed.version = true;
      else if (arg === '--max-price') parsed.options.maxPriceUsd = next();
      else if (arg === '--secret') parsed.options.secret = next();
      else if (arg === '--user-agent') parsed.options.userAgent = next();
      else if (arg === '--kind') {
        const kind = next();
        if (kind !== 'agent' && kind !== 'human') return { error: `--kind must be "agent" or "human"` };
        parsed.options.clientKind = kind;
      } else if (arg.startsWith('--max-price=')) parsed.options.maxPriceUsd = arg.slice('--max-price='.length);
      else if (arg.startsWith('--secret=')) parsed.options.secret = arg.slice('--secret='.length);
      else if (arg.startsWith('-')) return { error: `unknown option: ${arg}` };
      else if (!parsed.url) parsed.url = arg;
      else return { error: `unexpected argument: ${arg}` };
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) };
    }
  }
  return parsed;
}

function printHuman(result: Awaited<ReturnType<typeof fetchPaid>>): void {
  if (!result.ok) {
    console.error(`✗ PayPerPage fetch failed (${result.errorCode ?? 'error'})`);
    console.error(`  ${result.error ?? 'unknown error'}`);
    if (result.challenge) {
      const accepts = result.challenge.accepts?.[0];
      if (accepts) {
        console.error(`  Challenge: ${accepts.amount} atomic units of ${accepts.asset} to ${accepts.payTo} (${accepts.network})`);
      }
    }
    return;
  }

  console.log('PayPerPage · paid fetch');
  console.log(`  URL      ${result.url}`);
  console.log(
    result.paymentAttempted
      ? `  Flow     402 Payment Required → signed payment → ${result.status} OK`
      : `  Flow     ${result.status} OK (already unlocked)`,
  );
  if (result.article?.title) {
    console.log(`  Article  ${result.article.title}${result.article.slug ? ` (${result.article.slug})` : ''}`);
  }
  if (result.payment) {
    const p = result.payment;
    const assetLabel = p.assetCode === 'USDC' ? 'USDC (Stellar testnet)' : `${p.assetCode} — Test USDC (TUSD)`;
    console.log(`  Paid     ${p.amountUsd} ${assetLabel} — ${p.amountMicro} atomic units`);
    console.log(`  Payer    ${p.payer}`);
    console.log(`  Payee    ${p.payTo}`);
    console.log(`  Network  ${p.network}`);
    console.log(`  Tx       ${p.txHash}`);
    console.log(`  Explorer ${p.explorerUrl}`);
  }
  console.log('');
  console.log(result.content ?? JSON.stringify(result.article ?? {}, null, 2));
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const command = argv[0];

  if (!command || command === '-h' || command === '--help' || command === 'help') {
    console.log(HELP);
    process.exit(0);
  }
  if (command === '-v' || command === '--version') {
    console.log(AGENT_VERSION);
    process.exit(0);
  }
  if (command === 'mcp') {
    console.error('Run the MCP server with: pnpm mcp (or: npx tsx packages/agent/src/mcp.ts)');
    process.exit(0);
  }
  if (command !== 'fetch') {
    console.error(`unknown command: ${command}\n`);
    console.error(HELP);
    process.exit(2);
  }

  const parsed = parseFetchArgs(argv.slice(1));
  if ('error' in parsed) {
    console.error(`error: ${parsed.error}\n`);
    console.error(HELP);
    process.exit(2);
  }
  if (parsed.help) {
    console.log(HELP);
    process.exit(0);
  }
  if (parsed.version) {
    console.log(AGENT_VERSION);
    process.exit(0);
  }
  if (!parsed.url) {
    console.error('error: missing <url>\n');
    console.error(HELP);
    process.exit(2);
  }
  if (!/^https?:\/\//i.test(parsed.url)) {
    console.error('error: <url> must start with http:// or https://');
    process.exit(2);
  }

  const result = await fetchPaid(parsed.url, parsed.options);
  if (parsed.json) {
    console.log(JSON.stringify(result, null, 2));
  } else if (!parsed.quiet) {
    printHuman(result);
  }
  process.exit(result.ok ? 0 : 1);
}

main().catch((err) => {
  console.error(`fatal: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  process.exit(1);
});
