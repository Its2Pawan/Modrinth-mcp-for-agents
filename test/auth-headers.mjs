/** Approved-header token passthrough tests (no real token, no live write). */
import http from "node:http";
import handler from "../api/mcp.js";
import { extractModrinthToken } from "../dist/modrinth.js";

function assert(cond, label) { if (!cond) throw new Error(`FAIL: ${label}`); console.log(`ok - ${label}`); }
async function get(headers) {
  let status, body;
  const res = { on() {}, status(c) { status = c; return this; }, json(b) { body = b; return this; }, end() { return this; } };
  await handler({ method: "GET", headers }, res);
  return { status, body };
}
process.env.MODRINTH_TOKEN = "";
delete process.env.MCP_BEARER_TOKEN;
for (const [label, headers] of [
  ["x-api-key", { "x-api-key": "mrp_fake" }],
  ["api-key", { "api-key": "mrp_fake" }],
  ["x-api-token", { "x-api-token": "mrp_fake" }],
  ["x-auth-token", { "x-auth-token": "mrp_fake" }],
  ["Authorization raw", { authorization: "mrp_fake" }],
  ["Authorization Bearer", { authorization: "Bearer mrp_fake" }],
  ["legacy X-Modrinth-Token", { "x-modrinth-token": "mrp_fake" }],
]) {
  assert(extractModrinthToken(headers) === "mrp_fake", `extract ${label}`);
  const r = await get(headers);
  assert(r.status === 200 && r.body.writeTools === true, `GET writeTools via ${label}`);
}
assert(extractModrinthToken({ "x-api-key": "mrp_a", authorization: "Bearer mrp_b" }) === "mrp_a", "x-api-key priority over Authorization");

process.env.MCP_BEARER_TOKEN = "endpoint-secret";
let r = await get({ authorization: "Bearer endpoint-secret", "x-api-key": "mrp_fake" });
assert(r.status === 200 && r.body.writeTools === true, "endpoint Authorization + Modrinth x-api-key");
r = await get({ "x-auth-token": "endpoint-secret", authorization: "Bearer mrp_fake" });
assert(r.status === 200 && r.body.writeTools === true, "endpoint x-auth-token + Modrinth Authorization");
r = await get({ authorization: "Bearer endpoint-secret" });
assert(r.status === 200 && r.body.writeTools === false, "endpoint bearer alone is not Modrinth token");
r = await get({ "x-api-key": "mrp_fake" });
assert(r.status === 401, "Modrinth token alone does not bypass endpoint protection");
delete process.env.MCP_BEARER_TOKEN;
// Live passthrough proof: fake token in x-api-key must reach Modrinth
// (Modrinth 401 invalid credentials), not fail locally as "Auth required".
const srv = http.createServer((req, res) => { let b = ""; req.on("data", c => b += c); req.on("end", async () => { try { req.body = b ? JSON.parse(b) : undefined; } catch {} await handler(req, res); }); });
await new Promise(r => srv.listen(0, "127.0.0.1", r));
try {
  const url = `http://127.0.0.1:${srv.address().port}/mcp`;
  const rpc = async (method, params, id) => {
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-api-key": "mrp_fake_invalid" }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) });
    return r.text();
  };
  await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "auth-test", version: "1" } }, 1);
  const out = await rpc("tools/call", { name: "get_me", arguments: {} }, 2);
  assert(/Modrinth API 401/.test(out) && !/Auth required/.test(out), "x-api-key token forwarded to Modrinth (live 401 on fake token)");
} finally { srv.close(); }
console.log("\nAUTH HEADER TESTS PASSED");
