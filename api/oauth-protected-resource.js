// RFC 9728 OAuth Protected Resource Metadata for the Modrinth MCP server.
// Served at /.well-known/oauth-protected-resource (and .../mcp) via
// vercel.json rewrites. This server uses API-key auth, not OAuth: there is
// deliberately no authorization_servers entry, because no OAuth sign-in
// exists to start. Clients should send the user's own Modrinth token in
// the x-api-key header (Claude custom connector: Sign-in method = API key,
// Send as = x-api-key). Public READ tools need no token at all.
export default function handler(req, res) {
  const host = req.headers.host || "modrinth-mcp-for-agents.vercel.app";
  const proto = req.headers["x-forwarded-proto"] || "https";
  const origin = `${proto}://${host}`;
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=3600");
  return res.status(200).json({
    resource: `${origin}/mcp`,
    resource_name: "Modrinth MCP for Agents",
    resource_documentation: `${origin}/guide`,
    bearer_methods_supported: ["header"],
    scopes_supported: [],
    // Non-standard hints for API-key clients (ignored by OAuth clients):
    api_key_header: "x-api-key",
    api_key_description:
      "Send your own Modrinth personal access token in the x-api-key header. No OAuth sign-in. Public READ tools work without any token.",
  });
}
