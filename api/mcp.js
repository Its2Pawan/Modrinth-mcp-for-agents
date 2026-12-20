import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "../dist/server.js";
import { runWithModrinthToken } from "../dist/modrinth.js";
// Vercel serverless MCP endpoint: POST /api/mcp (also /mcp rewrite)
// Env: MODRINTH_TOKEN (write tools), MCP_BEARER_TOKEN (optional endpoint protection)
export default async function handler(req, res) {
  const bearer = process.env.MCP_BEARER_TOKEN;
  if (bearer && req.headers.authorization !== `Bearer ${bearer}`) {
    return res.status(401).json({ error: "Unauthorized: send Authorization: Bearer <MCP_BEARER_TOKEN>" });
  }
  if (req.method === "GET") return res.status(200).json({ name:"modrinth-mcp", version:"1.3.0", transport:"streamable-http", endpoint:"POST /api/mcp", writeTools: !!(req.headers["x-modrinth-token"] || process.env.MODRINTH_TOKEN), auth: "Send your own Modrinth token per-request: X-Modrinth-Token header (not stored)" });
  if (req.method !== "POST") return res.status(405).end("Method Not Allowed");
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { transport.close(); server.close(); });
  await server.connect(transport);
  await runWithModrinthToken(req.headers["x-modrinth-token"], () => transport.handleRequest(req, res, req.body));
}
