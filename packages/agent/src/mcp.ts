import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { AGENT_VERSION, fetchPaid } from './client.js';

/**
 * PayPerPage MCP server (stdio).
 *
 * Exposes one tool, `fetch_paid_url`, that lets an MCP client (Claude Desktop,
 * Cursor, any agent runtime) read an x402 pay-per-page URL: the tool handles the
 * 402 → sign → retry → settle loop using the configured `AGENT_SECRET` wallet on
 * Stellar testnet, with a per-call spend cap.
 *
 * Add to an MCP client config:
 *   { "mcpServers": { "payperpage": { "command": "pnpm", "args": ["run", "mcp"] } } }
 */
const TOOL_NAME = 'fetch_paid_url';

const server = new Server(
  { name: 'payperpage', version: AGENT_VERSION },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: TOOL_NAME,
      description:
        'Fetch a pay-per-page URL on Stellar testnet using the x402 protocol. If the resource answers 402 Payment Required, this tool signs a TUSD (Test USDC (TUSD)) payment with the configured agent wallet, settles it through the facilitator, and returns the unlocked content plus the settlement transaction hash. Refuses to pay above max_price_usd.',
      inputSchema: {
        type: 'object',
        properties: {
          url: {
            type: 'string',
            description: 'The http(s) URL of the pay-per-page resource to read.',
          },
          max_price_usd: {
            type: 'string',
            description: 'Maximum price to pay in USD as a decimal string, e.g. "0.05". Defaults to the configured cap (0.25).',
          },
        },
        required: ['url'],
        additionalProperties: false,
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  if (req.params.name !== TOOL_NAME) {
    return { isError: true, content: [{ type: 'text', text: `Unknown tool: ${req.params.name}` }] };
  }
  const args = (req.params.arguments ?? {}) as { url?: unknown; max_price_usd?: unknown };
  if (typeof args.url !== 'string' || !/^https?:\/\//i.test(args.url)) {
    return { isError: true, content: [{ type: 'text', text: 'Argument "url" must be an http(s) URL.' }] };
  }
  const maxPriceUsd =
    typeof args.max_price_usd === 'string'
      ? args.max_price_usd
      : typeof args.max_price_usd === 'number'
        ? String(args.max_price_usd)
        : undefined;
  const result = await fetchPaid(args.url, { maxPriceUsd });
  if (!result.ok) {
    return {
      isError: true,
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            { ok: false, errorCode: result.errorCode, error: result.error, status: result.status, url: result.url },
            null,
            2,
          ),
        },
      ],
    };
  }
  return {
    content: [
      {
        type: 'text',
        text: result.content ?? JSON.stringify(result.article ?? {}, null, 2),
      },
    ],
    structuredContent: {
      ok: true,
      url: result.url,
      title: result.article?.title,
      slug: result.article?.slug,
      payment: result.payment,
    },
  };
});

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`[payperpage-mcp] ${TOOL_NAME} ready (stdio) — signer from AGENT_SECRET`);
}

main().catch((err) => {
  console.error(`[payperpage-mcp] fatal: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
