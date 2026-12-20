/**
 * Hosted HTTP MCP handler (Vercel). Bundled into api/mcp.js by
 * scripts/build-vercel.mjs so the deployed function is a single
 * self-contained file (no dist/ or node_modules tracing at runtime).
 *
 * Auth model: no OAuth. Public READ tools need no token. The user's own
 * Modrinth token arrives per-request in x-api-key (Claude-approved header;
 * also api-key, x-api-token, x-auth-token, Authorization raw/Bearer, or
 * legacy X-Modrinth-Token) and is never stored or logged.
 *
 * Discovery (so Claude's connector sign-in detection works):
 * - initialize / ping / tools/list always succeed without auth, even when
 *   optional MCP_BEARER_TOKEN endpoint protection is enabled.
 * - GET /mcp returns server info with a Link header to the RFC 9728
 *   protected-resource metadata at /.well-known/oauth-protected-resource.
 * - A 401 (only when MCP_BEARER_TOKEN is set and missing/wrong on a
 *   protected call) carries WWW-Authenticate with resource_metadata.
 */
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./server.js";
import { extractModrinthToken, findEndpointBearerHeader, runWithModrinthToken } from "./modrinth.js";

type Req = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
};
type Res = {
  status: (code: number) => Res;
  json: (body: unknown) => Res;
  end: (body?: string) => Res;
  setHeader?: (name: string, value: string) => void;
  on: (event: string, fn: () => void) => void;
};

function originOf(req: Req): string {
  const host = (Array.isArray(req.headers.host) ? req.headers.host[0] : req.headers.host) || "modrinth-mcp-for-agents.vercel.app";
  const proto = (Array.isArray(req.headers["x-forwarded-proto"]) ? req.headers["x-forwarded-proto"][0] : req.headers["x-forwarded-proto"]) || "https";
  return `${proto}://${host}`;
}

const DISCOVERY_METHODS = new Set(["initialize", "ping", "tools/list", "notifications/initialized"]);

export default async function handler(req: Req, res: Res) {
  const origin = originOf(req);
  const metadataUrl = `${origin}/.well-known/oauth-protected-resource`;
  res.setHeader?.("Access-Control-Allow-Origin", "*");
  res.setHeader?.("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, x-api-key, api-key, x-api-token, x-auth-token, X-Modrinth-Token, Mcp-Session-Id, MCP-Protocol-Version");
  res.setHeader?.("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return res.status(204).end();

  const endpointBearer = process.env.MCP_BEARER_TOKEN;
  const endpointHeader = findEndpointBearerHeader(req.headers, endpointBearer);
  const modrinthToken = extractModrinthToken(req.headers, endpointHeader);
  const rpcMethod = (req.body as { method?: string } | undefined)?.method;
  const isDiscovery = req.method === "GET" || (rpcMethod !== undefined && DISCOVERY_METHODS.has(rpcMethod));

  if (endpointBearer && !endpointHeader && !isDiscovery) {
    res.setHeader?.("WWW-Authenticate", `Bearer resource_metadata="${metadataUrl}", error="invalid_token", error_description="Send the endpoint token in Authorization: Bearer, and your Modrinth token separately in x-api-key"`);
    return res.status(401).json({ error: "Unauthorized: send MCP_BEARER_TOKEN in Authorization: Bearer <value>, and your Modrinth token separately in x-api-key" });
  }

  if (req.method === "GET") {
    res.setHeader?.("Link", `<${metadataUrl}>; rel="oauth-protected-resource"`);
    return res.status(200).json({
      name: "modrinth-mcp",
      version: "1.3.0",
      transport: "streamable-http",
      endpoint: "POST /api/mcp",
      writeTools: !!(modrinthToken || process.env.MODRINTH_TOKEN),
      auth: "No OAuth sign-in. Public READ tools need no token. For AUTH/WRITE tools send your own Modrinth token per-request in x-api-key (also accepted: api-key, x-api-token, x-auth-token, Authorization raw/Bearer, X-Modrinth-Token). Token is not stored.",
      resource_metadata: metadataUrl,
    });
  }
  if (req.method !== "POST") return res.status(405).end("Method Not Allowed");

  const server = createServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { transport.close(); server.close(); });
  await server.connect(transport);
  await runWithModrinthToken(modrinthToken, () => transport.handleRequest(req as never, res as never, req.body));
}
