/**
 * MCP smoke test: spawns dist/index.js, speaks JSON-RPC over stdio.
 * Checks initialize, tools/list, and a live search_projects call.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const server = spawn("node", [path.join(root, "dist/index.js")], {
  stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, MODRINTH_TOKEN: "" },
});

let buffer = "";
const pending = new Map();
server.stdout.on("data", (chunk) => {
  buffer += chunk.toString();
  let idx;
  while ((idx = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id !== undefined && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  }
});

let nextId = 1;
function request(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, resolve);
    server.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 30000);
  });
}
function notify(method, params) {
  server.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
}

function assert(cond, label) {
  if (!cond) throw new Error(`FAIL: ${label}`);
  console.log(`ok - ${label}`);
}

try {
  const init = await request("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "smoke-test", version: "1.0.0" },
  });
  assert(init.result?.serverInfo?.name === "modrinth-mcp", "initialize returns modrinth-mcp");
  notify("notifications/initialized", {});

  const tools = await request("tools/list", {});
  const names = tools.result.tools.map((t) => t.name);
  console.log("tools:", names.join(", "));
  for (const expected of [
    "search_projects", "get_project", "list_versions", "get_version",
    "version_by_hash", "get_user", "get_user_projects", "tags", "statistics",
    "create_project","modify_project","create_version","modify_version","add_version_files","upload_gallery","change_icon","follow_project","list_notifications","delete_notification",
    "get_projects","get_project_dependencies","check_project","random_projects","get_project_team","patch_projects","delete_project","delete_project_icon","modify_gallery_image","delete_gallery_image","schedule_project","get_versions","get_version_by_number","delete_version","schedule_version","versions_from_hashes","latest_version_from_hash","latest_versions_from_hashes","delete_file_by_hash","get_users","get_me","get_followed_projects","modify_user","change_user_icon","delete_user_icon","payout_history","withdraw_payout","get_notifications","get_notification","read_notification","read_notifications","delete_notifications","get_threads","get_thread","send_thread_message","delete_thread_message","submit_report","get_reports","get_report","get_open_reports","modify_report","get_teams","get_team_members","add_team_member","modify_team_member","delete_team_member","join_team","transfer_team_ownership","license_text","forge_updates",
  ]) {
    assert(names.includes(expected), `tool present: ${expected}`);
  }

  const search = await request("tools/call", {
    name: "search_projects",
    arguments: { query: "sodium", limit: 3 },
  });
  assert(!search.result.isError, "live search_projects not an error");
  const data = JSON.parse(search.result.content[0].text);
  assert(Array.isArray(data.hits) && data.hits.length > 0, "live search returned hits");
  console.log("top hit:", data.hits[0].slug, "-", data.hits[0].title, `(${data.total_hits} total)`);

  const stats = await request("tools/call", { name: "statistics", arguments: {} });
  const statsData = JSON.parse(stats.result.content[0].text);
  assert(typeof statsData.projects === "number", "statistics returned project count");
  console.log("modrinth projects:", statsData.projects);

  const blocked = await request("tools/call", { name: "modify_project", arguments: { id_or_slug: "sodium", data: { title: "x" }, confirm: true } });
  assert(blocked.result.isError && /MODRINTH_TOKEN/.test(blocked.result.content[0].text), "write without token blocked");
  assert(names.length === 69, `69 tools covering all 77 API operations (got ${names.length})`);
  const deps = await request("tools/call", { name: "get_project_dependencies", arguments: { id_or_slug: "sodium" } });
  assert(!deps.result.isError, "live get_project_dependencies ok");
  const lic = await request("tools/call", { name: "license_text", arguments: { id: "MIT" } });
  assert(!lic.result.isError, "live license_text ok");
  const delBlocked = await request("tools/call", { name: "delete_project", arguments: { id_or_slug: "sodium", confirm: true } });
  assert(delBlocked.result.isError, "delete without token blocked");
  const authBlocked = await request("tools/call", { name: "get_me", arguments: {} });
  assert(authBlocked.result.isError, "auth read without token blocked");
  console.log("\nALL TESTS PASSED");
} finally {
  server.kill();
}
