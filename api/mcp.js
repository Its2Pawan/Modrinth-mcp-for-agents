import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "../dist/server.js";
import { extractModrinthToken, findEndpointBearerHeader, runWithModrinthToken } from "../dist/modrinth.js";
// Vercel serverless MCP endpoint: POST /api/mcp (also /mcp rewrite)
// User's Modrinth token (per-request, never stored/logged) may arrive in:
// x-api-key (recommended for Claude custom connector), api-key, x-api-token,
// x-auth-token, Authorization (raw or Bearer), or legacy X-Modrinth-Token.
// Env: MODRINTH_TOKEN (optional fallback), MCP_BEARER_TOKEN (optional endpoint protection)
export default async function handler(req, res) {
  const endpointBearer = process.env.MCP_BEARER_TOKEN;
  const endpointHeader = findEndpointBearerHeader(req.headers, endpointBearer);
  if (endpointBearer && !endpointHeader) {
    return res.status(401).json({ error: "Unauthorized: send MCP_BEARER_TOKEN in Authorization: Bearer <value>, and your Modrinth token separately in x-api-key" });
  }
  const modrinthToken = extractModrinthToken(req.headers, endpointHeader);
  if (req.method === "GET") return res.status(200).json({ name:"modrinth-mcp", version:"1.3.0", transport:"streamable-http", endpoint:"POST /api/mcp", writeTools: !!(modrinthToken || process.env.MODRINTH_TOKEN), auth: "Send your own Modrinth token per-request in x-api-key (also accepted: api-key, x-api-token, x-auth-token, Authorization raw/Bearer, X-Modrinth-Token). Token is not stored." });
  if (req.method !== "POST") return res.status(405).end("Method Not Allowed");
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { transport.close(); server.close(); });
  await server.connect(transport);
  await runWithModrinthToken(modrinthToken, () => transport.handleRequest(req, res, req.body));
}
