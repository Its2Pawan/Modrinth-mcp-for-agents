#!/usr/bin/env node
/**
 * Regenerate public/index.html, public/guide.html, public/llms.txt and
 * public/tools.json from the live MCP server (tools/list), so the hosted
 * guide can never drift from the real tools. Run after `npm run build`:
 *   node scripts/generate-guide.mjs
 * Categories/examples are preserved from the previous tools.json.
 */
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SITE = "https://modrinth-mcp-for-agents.vercel.app";
const prev = JSON.parse(readFileSync(path.join(root, "public/tools.json"), "utf8"));
const prevByName = new Map(prev.tools.map((t) => [t.name, t]));
const CATS = ["Projects", "Versions", "Version files", "Users", "Notifications", "Threads & reports", "Teams", "Tags & misc"];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function listTools() {
  return new Promise((resolve, reject) => {
    const srv = spawn("node", [path.join(root, "dist/index.js")], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, MODRINTH_TOKEN: "" } });
    let buf = ""; const pending = new Map(); let id = 0;
    srv.stdout.on("data", (c) => { buf += c; let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; const m = JSON.parse(line); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } } });
    const req = (method, params) => new Promise((res) => { const n = ++id; pending.set(n, res); srv.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n"); });
    (async () => {
      await req("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "guide-gen", version: "1.0.0" } });
      srv.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} }) + "\n");
      const r = await req("tools/list", {});
      srv.kill(); resolve(r.result.tools);
    })().catch(reject);
  });
}

const raw = await listTools();
const tools = raw.map((t) => {
  const p = prevByName.get(t.name) || {};
  const props = t.inputSchema?.properties || {};
  const kind = "confirm" in props ? "WRITE" : /^AUTH\b/.test(t.description || "") ? "AUTH" : "READ";
  const example = { ...(p.example || {}) };
  if (kind !== "WRITE") delete example.confirm;
  return { name: t.name, title: t.title || p.title || t.name, description: t.description || "", inputSchema: t.inputSchema, category: p.category || "Tags & misc", kind, example };
});
const counts = { READ: 0, AUTH: 0, WRITE: 0 };
tools.forEach((t) => counts[t.kind]++);
const byCat = CATS.map((c) => [c, tools.filter((t) => t.category === c)]).filter(([, l]) => l.length);

const CSS = `:root{--bg:#0a0a0a;--panel:#141414;--line:#262626;--ink:#fafafa;--muted:#a3a3a3;--faint:#8a8a8a;--accent:#ffffff;--header-h:57px;--toolbar-h:118px}
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);background-image:linear-gradient(rgba(255,255,255,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.035) 1px,transparent 1px);background-size:48px 48px;color:var(--ink);font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--accent);text-underline-offset:3px}:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:4px}
header{position:sticky;top:0;height:var(--header-h);background:rgba(10,10,10,.94);backdrop-filter:blur(8px);border-bottom:1px solid #262626;padding:0 24px;display:flex;gap:14px;align-items:center;z-index:30}
header b{font-size:19px;white-space:nowrap}header .by{color:var(--faint);white-space:nowrap}header nav{margin-left:auto;display:flex;gap:16px;flex-wrap:wrap}header nav a{text-decoration:none;color:var(--muted)}header nav a:hover{color:#ffffff}
.wrap{max-width:1180px;margin:auto;padding:28px 20px 80px}.hero{padding:40px 0 18px}.hero h1{font-size:clamp(34px,6vw,60px);line-height:1.05;margin:0 0 14px;text-wrap:balance}.hero h1 span{color:var(--accent);text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:8px}
.sub{color:var(--muted);font-size:18px;max-width:72ch}.btns{display:flex;gap:12px;flex-wrap:wrap;margin:22px 0}
.btn{background:#ededec;color:#0a0a0a;font-weight:700;padding:11px 18px;border-radius:8px;text-decoration:none;min-height:44px;display:inline-flex;align-items:center;transition:background .18s ease-out,transform .18s ease-out}.btn:hover{background:#ffffff}.btn:active{transform:scale(.98)}
.btn.ghost{background:transparent;color:var(--ink);border:1px solid #333333}.btn.ghost:hover{background:#141414;border-color:#737373}
.stats{display:flex;gap:12px;flex-wrap:wrap}.stat{border:1px solid var(--line);border-radius:14px;padding:14px 18px;background:var(--panel)}.stat b{font-size:26px;color:var(--accent);display:block;line-height:1.2}
pre{background:#000000;border:1px solid #262626;border-radius:12px;padding:16px;overflow:auto;font-size:13.5px;overflow-wrap:anywhere}code{color:#e5e5e5;overflow-wrap:anywhere}
.note{border-left:4px solid var(--accent);background:var(--panel);padding:14px 18px;border-radius:0 12px 12px 0}
.badge{font-size:12px;letter-spacing:.02em;font-weight:800;padding:3px 10px;border-radius:99px;white-space:nowrap}.read{background:#262626;color:#ffffff;border:1px solid #404040}.auth{background:#ffffff;color:#0a0a0a;border:1px solid #ffffff}.write{background:transparent;color:#ffffff;border:1px dashed #737373}
.catnav{display:flex;gap:8px;flex-wrap:wrap}.catnav a{border:1px solid #333333;padding:6px 12px;border-radius:99px;text-decoration:none;color:#d4d4d4;font-size:14px}
footer{color:var(--faint);border-top:1px solid #262626;padding:24px;text-align:center}
.layout{display:grid;grid-template-columns:220px minmax(0,1fr);gap:28px;align-items:start}
.sidebar{position:sticky;top:calc(var(--header-h) + var(--toolbar-h) + 16px);max-height:calc(100vh - var(--header-h) - var(--toolbar-h) - 32px);overflow:auto;padding-right:4px}
.sidebar h2{font-size:14px;text-transform:uppercase;letter-spacing:.06em;color:var(--faint);margin:0 0 10px}
.sidebar a{display:flex;justify-content:space-between;gap:8px;padding:8px 10px;border-radius:8px;color:#d4d4d4;text-decoration:none;font-size:15px}
.sidebar a:hover{background:var(--panel)}.sidebar .n{color:var(--accent);font-weight:700}
.toolbar{position:sticky;top:var(--header-h);z-index:20;background:rgba(10,10,10,.96);backdrop-filter:blur(8px);border-bottom:1px solid #262626;padding:14px 0 12px;margin-bottom:8px}
.filters{display:flex;gap:10px;flex-wrap:wrap}.filters input{flex:1;min-width:200px}
input,select{background:var(--panel);color:var(--ink);border:1px solid #333333;border-radius:10px;padding:11px 14px;font-size:16px;min-height:44px}
.result-count{color:var(--muted);margin:10px 2px 0;font-size:15px}.result-count b{color:var(--accent)}
section.cat{scroll-margin-top:calc(var(--header-h) + var(--toolbar-h) + 12px)}
section.cat>h2 span{color:var(--accent)}
.tool{border:1px solid var(--line);background:var(--panel);border-radius:16px;padding:20px;margin:14px 0;scroll-margin-top:calc(var(--header-h) + var(--toolbar-h) + 12px)}
.thead{display:flex;justify-content:space-between;gap:12px;align-items:center}.thead h3{margin:0;font-size:19px;overflow-wrap:anywhere}
.title{color:var(--muted);margin:4px 0}.tool ul{margin:6px 0;padding-left:20px;color:#d4d4d4}.tool em{color:var(--faint);font-style:normal}
.codehead{display:flex;justify-content:space-between;align-items:center;margin-top:14px;color:var(--faint);font-size:13px}
.copy{background:#1f1f1f;color:var(--ink);border:1px solid #333333;border-radius:8px;padding:8px 14px;cursor:pointer;min-height:36px;transition:background .18s ease-out}
.copy:hover{background:#2e2e2e}
.empty{border:1px dashed #333333;border-radius:16px;padding:36px 24px;text-align:center;color:var(--muted);margin:20px 0}
.empty b{color:var(--ink);display:block;font-size:19px;margin-bottom:6px}
[hidden]{display:none!important}
@media(max-width:820px){.layout{grid-template-columns:minmax(0,1fr)}.sidebar{position:static;max-height:none;overflow:visible}.sidebar nav{display:flex;flex-wrap:wrap;gap:6px}.sidebar a{border:1px solid #333333;border-radius:99px;padding:6px 12px}header{padding:0 14px}header .by{display:none}:root{--toolbar-h:150px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.copy,.btn{transition:none}.btn:active{transform:none}}`;

const HEAD = (title, desc) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}/guide"><style>${CSS}</style></head><body>
<header><b>modrinth-mcp</b><span class="by">by Its2Pawan</span><nav><a href="/">Home</a><a href="/guide">Tools Guide</a><a href="/tools.json">tools.json</a><a href="/llms.txt">llms.txt</a></nav></header>`;

const AUTH_HTML = `<h2>Authentication — bring your own token</h2>
<div class="note"><p><b>READ tools</b> need no token. <b>AUTH and WRITE tools</b> use your own Modrinth personal access token, sent per request. The server never stores or logs it.</p></div>
<pre>POST ${SITE}/mcp
x-api-key: YOUR_OWN_MODRINTH_TOKEN
Content-Type: application/json
Accept: application/json, text/event-stream</pre>
<p>Accepted token headers, in priority order: <code>X-Modrinth-Token</code> (legacy, only where custom headers are allowed), <code>x-api-key</code> (recommended — Claude-approved), <code>api-key</code>, <code>x-api-token</code>, <code>x-auth-token</code>, and <code>Authorization</code> (raw token or <code>Bearer &lt;token&gt;</code>). Send only one. If optional <code>MCP_BEARER_TOKEN</code> endpoint protection is enabled, send that value in a different supported header from your Modrinth token — for example endpoint auth in <code>Authorization: Bearer …</code> and Modrinth token in <code>x-api-key</code>.</p>
<p>In local stdio mode the token comes from the <code>MODRINTH_TOKEN</code> environment variable. Every WRITE or DELETE also requires <code>confirm=true</code>, and only after the user explicitly approves that exact change. Optional endpoint protection: set <code>MCP_BEARER_TOKEN</code> and send it in a different supported header from your Modrinth token (for example Authorization Bearer for endpoint + x-api-key for Modrinth).</p>
<h2>Agent rules</h2><ul>
<li>Never invent IDs — verify them first with <code>search_projects</code> or <code>get_project</code>.</li>
<li>Get valid search-facet values from the <code>tags</code> tool.</li>
<li>Use the hash tools to identify a jar or check for updates.</li>
<li>Re-confirm with the user before irreversible actions such as deletes, payouts, or ownership transfers.</li>
<li>File-upload tools (jar, icon, gallery) read local file paths, so they work in local stdio mode. On the hosted endpoint, reads and metadata edits work; your local files are not reachable.</li>
<li>Modrinth rate limit is about 300 requests per minute per IP.</li></ul>`;

const CONNECT_HTML = `<h2 id="connect">Connect your agent — every client</h2>
<div class="note"><p><b>Server URL:</b> <code>${SITE}/mcp</code> · <b>Name:</b> <code>Modrinthmcp MCP</code> · <b>Transport:</b> Streamable HTTP · <b>Guide:</b> <a href="${SITE}/guide">${SITE}/guide</a></p>
<p>READ tools work with <b>No sign-in</b>. For AUTH/WRITE tools, choose <b>API key</b> and send your own Modrinth token as the API key using the approved header <code>x-api-key</code>. Claude rejects unapproved custom header names such as <code>X-Modrinth-Token</code> (“This header name isn't approved”), so do not use Custom header in the Claude app. The server also accepts <code>api-key</code>, <code>x-api-token</code>, <code>x-auth-token</code>, <code>Authorization</code> (raw or Bearer), and legacy <code>X-Modrinth-Token</code> from clients that allow custom headers.</p></div>
<h3>1. Claude app / Claude.ai — Add custom connector</h3>
<ol>
<li>Open <b>Settings → Connectors → Add custom connector</b>.</li>
<li><b>Server URL:</b> <code>${SITE}/mcp</code></li>
<li><b>Name:</b> <code>Modrinthmcp MCP</code></li>
<li><b>Sign-in method:</b> choose <b>API key</b>. If Claude says “Couldn't detect the sign-in method”, that is expected — this server does not use OAuth.</li>
<li>For <b>Send as</b>, choose <b><code>x-api-key</code></b> from Claude's approved list. Do not choose Custom header — Claude will reject <code>X-Modrinth-Token</code> as not approved.</li>
<li><b>API key value:</b> paste only your own Modrinth personal access token, for example <code>mrp_xxxxxxxxxxxxxxxxxxxx</code>. Do not add <code>Bearer</code> before it.</li>
<li>Tap <b>Add</b>, enable the connector in a chat, then test: “Search Modrinth for Sodium.”</li>
</ol>
<p><b>Read-only option:</b> choose <b>No sign-in</b> instead of API key. Search/read tools work; AUTH and WRITE tools will ask for a token. Create a token in your Modrinth account settings and give it only the scopes you need.</p>
<h3>2. Claude Code — hosted HTTP</h3>
<pre>claude mcp add --transport http modrinth ${SITE}/mcp \
  --header "x-api-key: YOUR_OWN_MODRINTH_TOKEN"</pre>
<p>Read-only: omit the <code>--header</code> line. Verify with <code>claude mcp list</code>, <code>claude mcp get modrinth</code>, or <code>/mcp</code> inside Claude Code. Project JSON (<code>.mcp.json</code>):</p>
<pre>{
  "mcpServers": {
    "modrinth": {
      "type": "http",
      "url": "${SITE}/mcp",
      "headers": { "x-api-key": "YOUR_OWN_MODRINTH_TOKEN" }
    }
  }
}</pre>
<h3>3. Gemini CLI — hosted HTTP</h3>
<pre>gemini mcp add --transport http --scope user \
  --header "x-api-key: YOUR_OWN_MODRINTH_TOKEN" \
  modrinth ${SITE}/mcp</pre>
<p>Or add this to <code>~/.gemini/settings.json</code> (all projects) or <code>.gemini/settings.json</code> (one project). Gemini uses <code>httpUrl</code> for Streamable HTTP; <code>url</code> means SSE, so do not swap them.</p>
<pre>{
  "mcpServers": {
    "modrinth": {
      "httpUrl": "${SITE}/mcp",
      "headers": { "x-api-key": "YOUR_OWN_MODRINTH_TOKEN" },
      "trust": false
    }
  }
}</pre>
<p>Verify with <code>gemini mcp list</code> or <code>/mcp list</code>. Keep <code>trust: false</code> so write tools still ask for confirmation.</p>
<h3>4. Cursor — hosted HTTP</h3>
<p>Add to <code>.cursor/mcp.json</code> (project) or <code>~/.cursor/mcp.json</code> (global), then enable it in Cursor MCP settings:</p>
<pre>{
  "mcpServers": {
    "modrinth": {
      "url": "${SITE}/mcp",
      "headers": { "x-api-key": "${"$"}{env:MODRINTH_TOKEN}" }
    }
  }
}</pre>
<h3>5. Any other MCP client / raw HTTP</h3>
<p>Use Streamable HTTP, URL <code>${SITE}/mcp</code>, and this header when you need AUTH/WRITE tools:</p>
<pre>POST ${SITE}/mcp
x-api-key: YOUR_OWN_MODRINTH_TOKEN
Content-Type: application/json
Accept: application/json, text/event-stream</pre>
<h3>6. Local stdio (Claude Code, Gemini CLI, Claude Desktop, Cursor)</h3>
<p>Local mode is required for jar/icon/gallery file uploads because those tools read files from your computer.</p>
<pre>git clone https://github.com/Its2Pawan/Modrinth-mcp-for-agents.git
cd Modrinth-mcp-for-agents
npm install
npm run build</pre>
<pre>{
  "mcpServers": {
    "modrinth": {
      "command": "node",
      "args": ["/absolute/path/to/Modrinth-mcp-for-agents/dist/index.js"],
      "env": { "MODRINTH_TOKEN": "YOUR_OWN_MODRINTH_TOKEN" }
    }
  }
}</pre>
<p>Claude Code shortcut: <code>claude mcp add --env MODRINTH_TOKEN=YOUR_OWN_MODRINTH_TOKEN modrinth -- node /absolute/path/to/Modrinth-mcp-for-agents/dist/index.js</code></p>
<h3>Token, scopes, and safety</h3>
<ul>
<li>Your token is forwarded to Modrinth only for that request; this server does not store or log it.</li>
<li>Never commit a real token to GitHub or paste it into a public config. Use the client's secret/API-key field or an environment variable.</li>
<li>Give the token only needed scopes, for example project/version read or write scopes for uploads/edits.</li>
<li>Every WRITE/DELETE also requires <code>confirm=true</code> after you explicitly approve that exact change.</li>
<li>If a self-hosted deployment sets <code>MCP_BEARER_TOKEN</code>, that is separate endpoint protection: send it in a different supported header from your Modrinth token — for example <code>Authorization: Bearer &lt;MCP_BEARER_TOKEN&gt;</code> plus Modrinth token in <code>x-api-key</code>. It is not your Modrinth token.</li>
</ul>
<h3>Troubleshooting</h3>
<ul>
<li><b>Couldn't detect sign-in / OAuth failed:</b> choose API key → Send as <code>x-api-key</code>, or No sign-in for reads.</li>
<li><b>“This header name isn't approved”:</b> you used Custom header with <code>X-Modrinth-Token</code>. Go back and choose approved <code>x-api-key</code> instead; the server treats it as your Modrinth token.</li>
<li><b>401 / token required:</b> header name is wrong, token is empty/expired, or token lacks the needed scope.</li>
<li><b>Tools list empty:</b> URL must end in <code>/mcp</code>, not <code>/guide</code>; remove and re-add the connector.</li>
<li><b>Upload cannot find file:</b> hosted mode cannot read your local jar; use local stdio mode.</li>
<li><b>Gemini connection error:</b> use <code>httpUrl</code>, not <code>url</code>, for this Streamable HTTP endpoint.</li>
</ul>`;

function paramList(t) {
  const props = t.inputSchema?.properties || {};
  const req = new Set(t.inputSchema?.required || []);
  const names = Object.keys(props);
  if (!names.length) return "<ul><li>No parameters.</li></ul>";
  return "<ul>" + names.map((n) => {
    const p = props[n];
    const type = p.type || (p.enum ? "string" : "value");
    const en = p.enum ? ` · one of: ${p.enum.join(", ")}` : "";
    const range = [p.minimum !== undefined ? `min ${p.minimum}` : "", p.maximum !== undefined && p.maximum < 1e15 ? `max ${p.maximum}` : ""].filter(Boolean).join(", ");
    const desc = p.description ? ` — ${esc(p.description)}` : "";
    return `<li><code>${esc(n)}</code> <em>${esc(type)} · ${req.has(n) ? "required" : "optional"}${range ? " · " + range : ""}${esc(en)}</em>${desc}</li>`;
  }).join("") + "</ul>";
}

const toolCard = (t) => `<article class="tool" id="tool-${esc(t.name)}" data-name="${esc(t.name)}" data-kind="${t.kind}" data-cat="${esc(t.category)}">
<div class="thead"><h3><code>${esc(t.name)}</code></h3><span class="badge ${t.kind.toLowerCase()}">${t.kind}</span></div>
<p class="title">${esc(t.title)}</p><p>${esc(t.description)}</p>
<h4>Parameters</h4>${paramList(t)}
<div class="codehead"><span>Example tool call</span><button class="copy" type="button">Copy</button></div>
<pre>${esc(JSON.stringify({ name: t.name, arguments: t.example }, null, 2))}</pre></article>`;

const guide = `${HEAD(`Tools Guide — modrinth-mcp (${tools.length} tools)`, "Every modrinth-mcp tool with parameters, auth level and a copy-ready example for AI agents.")}
<main class="wrap"><section class="hero"><h1>Tools Guide</h1>
<p class="sub">All ${tools.length} tools · 77/77 Modrinth API operations. <span class="badge read">READ</span> ${counts.READ} no token · <span class="badge auth">AUTH</span> ${counts.AUTH} your token · <span class="badge write">WRITE</span> ${counts.WRITE} your token + confirm=true.</p>
<p class="sub">Live demo: <a href="${SITE}/guide">${SITE}/guide</a> · MCP endpoint: <code>POST ${SITE}/mcp</code></p></section>
${AUTH_HTML}
${CONNECT_HTML}
<div class="toolbar"><div class="filters"><input id="q" type="search" placeholder="Search tools… e.g. upload, hash, team" aria-label="Search tools"><select id="kind" aria-label="Filter by type"><option value="">All types (${tools.length})</option><option value="READ">READ (${counts.READ})</option><option value="AUTH">AUTH (${counts.AUTH})</option><option value="WRITE">WRITE (${counts.WRITE})</option></select></div>
<p class="result-count" id="result-count" role="status" aria-live="polite">Showing <b>${tools.length}</b> of ${tools.length} tools</p></div>
<div class="layout"><aside class="sidebar"><h2>Categories</h2><nav>${byCat.map(([c, l]) => `<a href="#${slug(c)}"><span>${esc(c)}</span><span class="n" data-cat-count="${esc(c)}">${l.length}</span></a>`).join("")}</nav></aside>
<div>${byCat.map(([c, l]) => `<section class="cat" id="${slug(c)}"><h2>${esc(c)} <span data-cat-count="${esc(c)}">${l.length}</span></h2>${l.map(toolCard).join("")}</section>`).join("")}
<div class="empty" id="empty" hidden><b>No tools match your search</b>Try a different keyword, or clear the type filter.<br><br><button class="copy" id="clear" type="button">Clear search and filters</button></div>
</div></div></main>
<footer>modrinth-mcp v${prev.version} by Its2Pawan · <a href="${SITE}/guide">${SITE}/guide</a> · Modrinth API docs: <a href="https://docs.modrinth.com/api/">docs.modrinth.com/api</a></footer>
<script>
document.querySelectorAll('.copy').forEach(b=>{if(b.id==='clear')return;b.onclick=async()=>{try{await navigator.clipboard.writeText(b.closest('.tool').querySelector('pre').innerText);b.textContent='Copied!'}catch(e){b.textContent='Copy failed'}setTimeout(()=>b.textContent='Copy',1200)}});
const q=document.getElementById('q'),k=document.getElementById('kind'),rc=document.getElementById('result-count'),empty=document.getElementById('empty');
const cards=[...document.querySelectorAll('.tool')];
function filt(){const s=q.value.trim().toLowerCase();let shown=0;const perCat={};
cards.forEach(t=>{const ok=(!s||t.innerText.toLowerCase().includes(s))&&(!k.value||t.dataset.kind===k.value);t.hidden=!ok;if(ok){shown++;perCat[t.dataset.cat]=(perCat[t.dataset.cat]||0)+1}});
document.querySelectorAll('section.cat').forEach(c=>{const n=c.querySelectorAll('.tool:not([hidden])').length;c.hidden=n===0});
document.querySelectorAll('[data-cat-count]').forEach(el=>{el.textContent=perCat[el.dataset.catCount]||0});
rc.innerHTML='Showing <b>'+shown+'</b> of ${tools.length} tools'+(s||k.value?' (filtered)':'');
empty.hidden=shown!==0}
q.addEventListener('input',filt);k.addEventListener('change',filt);
document.getElementById('clear').onclick=()=>{q.value='';k.value='';filt();q.focus()};
filt();
</script></body></html>`;

const index = `${HEAD("modrinth-mcp — Modrinth MCP server by Its2Pawan", "All 77 Modrinth API operations as 69 MCP tools for Claude Code, Gemini CLI and any MCP agent.")}
<main class="wrap"><section class="hero"><h1>Modrinth, full power<br><span>for your AI agent.</span></h1>
<p class="sub">All <b>77 Modrinth API v2 operations</b> as <b>${tools.length} MCP tools</b> — search, download info, hash lookup, upload, edit, teams, notifications, reports. Claude Code, Gemini CLI, Muse, any MCP client.</p>
<p class="sub">Live demo: <a href="${SITE}/guide">${SITE}/guide</a> · MCP endpoint: <code>POST ${SITE}/mcp</code></p>
<div class="btns"><a class="btn" href="/guide">Tools Guide — all ${tools.length} tools</a><a class="btn ghost" href="/llms.txt">Agent guide (llms.txt)</a><a class="btn ghost" href="/tools.json">tools.json</a></div>
<div class="stats"><div class="stat"><b>${tools.length}</b>tools</div><div class="stat"><b>77/77</b>API operations</div><div class="stat"><b>${counts.READ} READ</b>no token</div><div class="stat"><b>${counts.AUTH} AUTH</b>your token</div><div class="stat"><b>${counts.WRITE} WRITE</b>token + confirm</div><div class="stat"><b>0</b>tokens stored</div></div></section>
${CONNECT_HTML}
${AUTH_HTML}
<h2>Tool categories</h2><div class="catnav">${byCat.map(([c, l]) => `<a href="/guide#${slug(c)}">${esc(c)} (${l.length})</a>`).join("")}</div>
<p>Every tool's full description, parameters and copy-ready example are in the <a href="/guide">Tools Guide</a>. Machine-readable versions for agents: <a href="/llms.txt">/llms.txt</a> and <a href="/tools.json">/tools.json</a>.</p>
</main><footer>modrinth-mcp v${prev.version} by Its2Pawan · <a href="${SITE}/guide">${SITE}/guide</a> · Modrinth API docs: <a href="https://docs.modrinth.com/api/">docs.modrinth.com/api</a></footer></body></html>`;

const llms = `# modrinth-mcp — Agent Tools Guide (by Its2Pawan)

Live guide: ${SITE}/guide
MCP endpoint: POST ${SITE}/mcp (also /api/mcp). Public READ tools (${counts.READ}) need no token.
AUTH (${counts.AUTH}) and WRITE (${counts.WRITE}) tools: send your own Modrinth token per-request in the \`x-api-key: <token>\` header (also accepted: api-key, x-api-token, x-auth-token, Authorization raw/Bearer, legacy X-Modrinth-Token; never stored or logged), or set MODRINTH_TOKEN for local stdio.
Every WRITE/DELETE also needs confirm=true, only after explicit user approval of that exact change. Never invent IDs; search/get first. Rate limit about 300/min per IP.
File-upload tools read local paths and work in local stdio mode; the hosted endpoint supports reads and metadata edits.

## Connect
- Claude app custom connector: Server URL ${SITE}/mcp, Name Modrinthmcp MCP, Sign-in method API key, Send as x-api-key (Claude-approved; Custom header X-Modrinth-Token is rejected as not approved), value = user's own Modrinth token only (no Bearer prefix). No sign-in = READ tools only.
- Claude Code hosted: claude mcp add --transport http modrinth ${SITE}/mcp --header "x-api-key: YOUR_OWN_MODRINTH_TOKEN"
- Gemini CLI hosted: gemini mcp add --transport http --scope user --header "x-api-key: YOUR_OWN_MODRINTH_TOKEN" modrinth ${SITE}/mcp ; settings.json uses httpUrl (not url) + headers + trust:false.
- Cursor: .cursor/mcp.json or ~/.cursor/mcp.json with url ${SITE}/mcp and headers x-api-key.
- Local stdio: node dist/index.js with env MODRINTH_TOKEN; required for local file uploads.
- Verify: ask agent to search Modrinth for Sodium; check tools list contains 69 tools.

## Tools (${tools.length})
${byCat.map(([c, l]) => `\n### ${c} (${l.length})\n` + l.map((t) => `- \`${t.name}\` [${t.kind}] ${t.description} Example: ${JSON.stringify(t.example)}`).join("\n")).join("\n")}
`;

writeFileSync(path.join(root, "public/guide.html"), guide);
writeFileSync(path.join(root, "public/index.html"), index);
writeFileSync(path.join(root, "public/llms.txt"), llms);
writeFileSync(path.join(root, "public/tools.json"), JSON.stringify({ name: prev.name, version: prev.version, by: prev.by, site: SITE, counts, tools }, null, 2));
console.log(`generated guide: ${tools.length} tools READ=${counts.READ} AUTH=${counts.AUTH} WRITE=${counts.WRITE}`);
