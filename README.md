# modrinth-mcp

Modrinth API MCP server by **Its2Pawan** — search mods, modpacks, resource packs,
shaders and plugins on [Modrinth](https://modrinth.com) from **Claude Code**,
**Gemini CLI**, **Muse**, or any MCP client. Node.js + TypeScript, stdio transport.

API docs: https://docs.modrinth.com/api/

## Tools — ALL 77 Modrinth API v2 operations (69 tools, v1.3.0)

Every operation from https://docs.modrinth.com/api/ is covered. `tags` covers the
7 tag-list operations and `follow_project` covers follow+unfollow, so 69 tools = 77 operations.

**Projects:** `search_projects`, `get_project`, `get_projects`, `get_project_dependencies`,
`check_project`, `random_projects`, `get_project_team`, `create_project`, `modify_project`,
`patch_projects`, `delete_project`, `change_icon`, `delete_project_icon`, `upload_gallery`,
`modify_gallery_image`, `delete_gallery_image`, `follow_project`, `schedule_project`

**Versions:** `list_versions`, `get_version`, `get_versions`, `get_version_by_number`,
`create_version`, `modify_version`, `delete_version`, `add_version_files`, `schedule_version`

**Version files:** `version_by_hash`, `versions_from_hashes`, `latest_version_from_hash`,
`latest_versions_from_hashes`, `delete_file_by_hash`

**Users:** `get_user`, `get_users`, `get_me`, `get_user_projects`, `get_followed_projects`,
`modify_user`, `change_user_icon`, `delete_user_icon`, `payout_history`, `withdraw_payout`

**Notifications:** `list_notifications`, `get_notifications`, `get_notification`,
`read_notification`, `read_notifications`, `delete_notification`, `delete_notifications`

**Threads & reports:** `get_threads`, `get_thread`, `send_thread_message`,
`delete_thread_message`, `submit_report`, `get_reports`, `get_report`,
`get_open_reports`, `modify_report`

**Teams:** `get_teams`, `get_team_members`, `add_team_member`, `modify_team_member`,
`delete_team_member`, `join_team`, `transfer_team_ownership`

**Tags & misc:** `tags` (category/loader/game_version/license/donation_platform/
report_type/project_type/side_type), `license_text`, `statistics`, `forge_updates`

Safety: public reads need no token. AUTH reads need a token. Every WRITE/DELETE
needs a token (per-request `x-api-key` header (approved headers below) or `MODRINTH_TOKEN` env)
**and** `confirm=true` after explicit user approval of that exact change.

## Connect — every client (hosted demo)

- **Server URL:** `https://modrinth-mcp-for-agents.vercel.app/mcp`
- **Name:** `Modrinthmcp MCP`
- **Transport:** Streamable HTTP
- **Guide:** https://modrinth-mcp-for-agents.vercel.app/guide

READ tools work with **No sign-in**. For AUTH/WRITE tools, choose **API key**
and send your own Modrinth token using Claude's approved `x-api-key`
header. Claude rejects unapproved custom names such as `X-Modrinth-Token`
(“This header name isn't approved”), so do not use Custom header in the
Claude app. The server also accepts `api-key`, `x-api-token`,
`x-auth-token`, `Authorization` (raw or Bearer), and legacy
`X-Modrinth-Token` from clients that allow custom headers.

### Claude app / Claude.ai — Add custom connector

1. Open **Settings → Connectors → Add custom connector**.
2. **Server URL:** `https://modrinth-mcp-for-agents.vercel.app/mcp`
3. **Name:** `Modrinthmcp MCP`
4. **Sign-in method:** **API key**. “Couldn't detect the sign-in method” is
   expected because this server does not use OAuth.
5. For **Send as**, choose **`x-api-key`** from Claude's approved list.
   Do not choose Custom header — `X-Modrinth-Token` is not approved by Claude.
6. **API key value:** only your Modrinth token, e.g. `mrp_xxxx` — no `Bearer` prefix.
7. Tap **Add**, enable the connector, test: “Search Modrinth for Sodium.”

Read-only option: choose **No sign-in**; AUTH/WRITE tools will require a token.

### Claude Code — hosted HTTP

```bash
claude mcp add --transport http modrinth https://modrinth-mcp-for-agents.vercel.app/mcp \
  --header "x-api-key: YOUR_OWN_MODRINTH_TOKEN"
```

Verify with `claude mcp list`, `claude mcp get modrinth`, or `/mcp`.

### Gemini CLI — hosted HTTP

```bash
gemini mcp add --transport http --scope user \
  --header "x-api-key: YOUR_OWN_MODRINTH_TOKEN" \
  modrinth https://modrinth-mcp-for-agents.vercel.app/mcp
```

Or `~/.gemini/settings.json` — Gemini uses `httpUrl` for Streamable HTTP
(`url` means SSE):

```json
{
  "mcpServers": {
    "modrinth": {
      "httpUrl": "https://modrinth-mcp-for-agents.vercel.app/mcp",
      "headers": { "x-api-key": "YOUR_OWN_MODRINTH_TOKEN" },
      "trust": false
    }
  }
}
```

Verify with `gemini mcp list` or `/mcp list`.

### Cursor — hosted HTTP

`.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "modrinth": {
      "url": "https://modrinth-mcp-for-agents.vercel.app/mcp",
      "headers": { "x-api-key": "${env:MODRINTH_TOKEN}" }
    }
  }
}
```

### Any MCP client / raw HTTP

```http
POST https://modrinth-mcp-for-agents.vercel.app/mcp
x-api-key: YOUR_OWN_MODRINTH_TOKEN
Content-Type: application/json
Accept: application/json, text/event-stream
```

### Troubleshooting

- “Couldn't start sign-in” → this server has no OAuth sign-in to start. Remove the
  connector, re-add it with Sign-in method **API key** → Send as `x-api-key`
  (or **No sign-in** for reads). Discovery metadata lives at
  `/.well-known/oauth-protected-resource`; `initialize`/`tools/list` need no auth.
- “This header name isn't approved” → do not use Custom header `X-Modrinth-Token`;
  choose approved `x-api-key` (server treats it as your Modrinth token).
- 401/token required → wrong header name, empty/expired token, or missing scope.
- Empty tools → URL must end `/mcp`, not `/guide`; remove and re-add.
- Upload file not found → hosted mode cannot read local files; use local stdio.
- Gemini error → use `httpUrl`, not `url`.

## Install

Requires Node.js 20+.

```bash
cd modrinth-mcp
npm install
npm run build
```

## Configure

### Claude Code

Either run:

```bash
claude mcp add modrinth -- node /absolute/path/to/modrinth-mcp/dist/index.js
```

or put this in `.mcp.json` (project root) — see `examples/claude-code.mcp.json`:

```json
{
  "mcpServers": {
    "modrinth": {
      "command": "node",
      "args": ["/absolute/path/to/modrinth-mcp/dist/index.js"],
      "env": { "MODRINTH_TOKEN": "" }
    }
  }
}
```

### Gemini CLI

Add to `~/.gemini/settings.json` — see `examples/gemini-settings.json`:

```json
{
  "mcpServers": {
    "modrinth": {
      "command": "node",
      "args": ["/absolute/path/to/modrinth-mcp/dist/index.js"],
      "env": { "MODRINTH_TOKEN": "" },
      "trust": false
    }
  }
}
```

### Muse

Same `mcpServers` block in `claude_desktop_config.json` —
see `examples/claude-desktop-config.json`.

## Auth (optional)

Most Modrinth API reads need **no token**. For private data (draft projects,
your notifications, etc.) create a personal access token in your
[Modrinth account settings](https://modrinth.com/settings/account) and set:

```bash
MODRINTH_TOKEN=mrp_xxxxxxxxxxxxxxxxxxxx
```

in the `env` block of your MCP config. Never commit a real token to git.

Other env vars:

- `MODRINTH_USER_AGENT` — override the User-Agent header
  (default `Its2Pawan/modrinth-mcp/1.0.0`; Modrinth requires a unique one).
- `MODRINTH_API_BASE` — override API base (default `https://api.modrinth.com/v2`,
  staging: `https://staging-api.modrinth.com/v2`).

Rate limit: 300 requests/minute per IP (Modrinth policy).

## Example prompts

- "Search Modrinth for performance mods for Fabric 1.21.1"
- "Get the latest Sodium version for 1.21.1 and give me the download URL"
- "Which mod is this jar? sha1 = abc123…"
- "List all projects by user jellysquid3"
- "What loaders does Modrinth support?"

## Regenerate the guide

After changing tools, rebuild and regenerate the hosted guide from the live
`tools/list` so it never drifts from the server:

```bash
npm run build
node scripts/generate-guide.mjs
```

## Test

```bash
npm test
```

Runs an MCP smoke test: `initialize`, `tools/list`, and a live
`search_projects` call against the real Modrinth API.

## License

MIT. Not affiliated with Modrinth. Modrinth data belongs to its respective owners.

## Write tools (edit / upload own projects)

`create_project`, `modify_project`, `create_version` (upload jar/zip/mrpack from local `file_paths`),
`modify_version`, `add_version_files`, `upload_gallery`, `change_icon`, `follow_project`,
`list_notifications`, `delete_notification`.

Safety: every write needs a Modrinth token **and** `confirm=true` (only after the user
explicitly approves that exact change). Token scopes must match the action
(e.g. PROJECT_CREATE, PROJECT_WRITE, VERSION_CREATE, VERSION_WRITE, USER_READ).

## Vercel hosting (HTTP MCP)

Live demo: **https://modrinth-mcp-for-agents.vercel.app/guide** — endpoint is `POST https://modrinth-mcp-for-agents.vercel.app/mcp`
(also `/api/mcp`). To self-host, deploy this folder on Vercel; `vercel.json` builds automatically.

```bash
npm i -g vercel
vercel deploy --prod
```

### Token auth — per-request (recommended, server stores nothing)

Each user sends **their own** Modrinth token on every request:

```
x-api-key: mrp_xxxxxxxxxxxxxxxxxxxx
```

Accepted headers (send only one): `x-api-key` (recommended, Claude-approved),
`api-key`, `x-api-token`, `x-auth-token`, `Authorization` (raw or `Bearer <token>`),
and legacy `X-Modrinth-Token` where custom headers are allowed. Claude's custom
connector rejects `X-Modrinth-Token` as not approved — choose **API key →
Send as `x-api-key`** there.

The server only forwards it to Modrinth for that request (AsyncLocalStorage context) —
it is never stored, logged, or shared between users. Without it, read tools still work
and write tools are blocked.

Optional env vars (Vercel → Project → Settings → Environment Variables):

- `MODRINTH_TOKEN` — fallback token if a request sends no token header.
- `MCP_BEARER_TOKEN` — protect the endpoint itself; send it in a different
  supported header from your Modrinth token (for example
  `Authorization: Bearer <value>` for endpoint + `x-api-key` for Modrinth).

Client config example (Claude Code):

```bash
claude mcp add --transport http modrinth https://modrinth-mcp-for-agents.vercel.app/mcp \
  --header "x-api-key: mrp_xxxx" \
  --header "Authorization: Bearer <MCP_BEARER_TOKEN>"
```

Note: file upload tools (`create_version` etc.) read local file paths, so they work in
stdio/local mode. On Vercel there is no local disk access to user files — use the hosted
endpoint for reads + metadata edits, local stdio for jar uploads.

## Hosted guide (Vercel)

Same Vercel project hosts the agent tools guide — no extra deploy:

- `/` — landing page + connect instructions
- `/guide` — all 69 tools (24 READ, 11 AUTH, 34 WRITE): description, parameters, auth level, copy-ready examples, search/filter with live counts
- `/llms.txt` — machine-readable agent guide
- `/tools.json` — full tool schemas as JSON
- `POST /mcp` — the MCP endpoint itself

Deploy: `vercel deploy --prod` (or import the folder in Vercel). Optional env:
`MCP_BEARER_TOKEN` (endpoint protection). Users send their own Modrinth token
per-request via `x-api-key` header — never stored.
