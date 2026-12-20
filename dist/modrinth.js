/**
 * Modrinth API v2 client.
 * Docs: https://docs.modrinth.com/api/
 * Auth is optional: set MODRINTH_TOKEN (personal access token) for private data.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
const tokenCtx = new AsyncLocalStorage();
export const runWithModrinthToken = (token, fn) => token ? tokenCtx.run(token, fn) : fn();
export const currentToken = () => tokenCtx.getStore() || process.env.MODRINTH_TOKEN;
/**
 * Headers that may carry the user's own Modrinth token on hosted HTTP.
 * `x-api-key` is first among the Claude-approved options because Claude's
 * custom-connector UI rejects unapproved custom names such as
 * `X-Modrinth-Token`. The legacy custom name stays supported for clients
 * that allow it. `Authorization` may be raw or `Bearer <token>`.
 */
export const MODRINTH_TOKEN_HEADERS = [
    "x-modrinth-token",
    "x-api-key",
    "api-key",
    "x-api-token",
    "x-auth-token",
    "authorization",
];
export function normalizeTokenValue(value) {
    const raw = Array.isArray(value) ? value[0] : value;
    if (!raw)
        return undefined;
    const token = raw.trim().replace(/^Bearer\s+/i, "").trim();
    return token || undefined;
}
/** First non-empty Modrinth token from supported headers (never logged/stored). */
export function extractModrinthToken(headers, excludeHeader) {
    const lower = {};
    for (const [name, value] of Object.entries(headers || {}))
        lower[name.toLowerCase()] = value;
    for (const name of MODRINTH_TOKEN_HEADERS) {
        if (name === excludeHeader?.toLowerCase())
            continue;
        const token = normalizeTokenValue(lower[name]);
        if (token)
            return token;
    }
    return undefined;
}
/**
 * If optional endpoint protection is enabled, find which supported header
 * carries MCP_BEARER_TOKEN so that value is not mistaken for a Modrinth token.
 * This lets a client send endpoint auth in Authorization and the Modrinth
 * token in x-api-key (or the reverse pair).
 */
export function findEndpointBearerHeader(headers, endpointBearer) {
    if (!endpointBearer)
        return undefined;
    const lower = {};
    for (const [name, value] of Object.entries(headers || {}))
        lower[name.toLowerCase()] = value;
    for (const name of MODRINTH_TOKEN_HEADERS) {
        if (normalizeTokenValue(lower[name]) === endpointBearer)
            return name;
    }
    return undefined;
}
const API_BASE = process.env.MODRINTH_API_BASE ?? "https://api.modrinth.com/v2";
const USER_AGENT = process.env.MODRINTH_USER_AGENT ?? "Its2Pawan/modrinth-mcp/1.3.0";
export class ModrinthError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
        this.name = "ModrinthError";
    }
}
export async function modrinthGet(path, params = {}) {
    const url = new URL(API_BASE.replace(/\/$/, "") + path);
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== "") {
            url.searchParams.set(key, String(value));
        }
    }
    const headers = {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
    };
    const token = currentToken();
    if (token)
        headers.Authorization = token;
    let res;
    try {
        res = await fetch(url, { headers });
    }
    catch (err) {
        throw new ModrinthError(0, `Network error calling Modrinth API: ${err instanceof Error ? err.message : String(err)}`);
    }
    const text = await res.text();
    let data = undefined;
    if (text) {
        try {
            data = JSON.parse(text);
        }
        catch {
            data = text;
        }
    }
    if (!res.ok) {
        const detail = data && typeof data === "object" && "description" in data
            ? String(data.description)
            : typeof data === "string"
                ? data
                : res.statusText;
        const hint = res.status === 401
            ? " (check MODRINTH_TOKEN / token scopes)"
            : res.status === 404
                ? " (not found — check the id/slug/username/hash)"
                : res.status === 429
                    ? ` (rate limited, reset in ${res.headers.get("x-ratelimit-reset") ?? "?"}s)`
                    : "";
        throw new ModrinthError(res.status, `Modrinth API ${res.status} on ${path}: ${detail}${hint}`);
    }
    return data;
}
export function requireAuth() {
    if (!currentToken())
        throw new ModrinthError(401, "Auth required: send your own token per-request in x-api-key header (also accepted: api-key, x-api-token, x-auth-token, Authorization, X-Modrinth-Token), or set MODRINTH_TOKEN env.");
}
export function requireWrite(confirm) {
    if (!currentToken())
        throw new ModrinthError(401, "Write blocked: no Modrinth token. Send your own token per-request in x-api-key header (also accepted: api-key, x-api-token, x-auth-token, Authorization, X-Modrinth-Token), or set MODRINTH_TOKEN env.");
    if (confirm !== true)
        throw new ModrinthError(400, "Write blocked: pass confirm=true only after the user explicitly approves this exact change.");
}
export async function modrinthRequest(method, pathName, opts = {}) {
    const url = new URL(API_BASE.replace(/\/$/, "") + pathName);
    for (const [k, v] of Object.entries(opts.params ?? {}))
        if (v !== undefined && v !== "")
            url.searchParams.set(k, String(v));
    const headers = { "User-Agent": USER_AGENT, Accept: "application/json" };
    if (currentToken())
        headers.Authorization = currentToken();
    let body;
    if (opts.form)
        body = opts.form;
    else if (opts.rawFile) {
        body = new Uint8Array(await readFile(opts.rawFile));
        headers["Content-Type"] = "application/octet-stream";
    }
    else if (opts.json !== undefined) {
        body = JSON.stringify(opts.json);
        headers["Content-Type"] = "application/json";
    }
    const res = await fetch(url, { method, headers, body });
    const text = await res.text();
    let data = text || { ok: true, status: res.status };
    if (text) {
        try {
            data = JSON.parse(text);
        }
        catch { }
    }
    if (!res.ok) {
        const detail = data && typeof data === "object" && "description" in data ? String(data.description) : typeof data === "string" ? data : res.statusText;
        throw new ModrinthError(res.status, `Modrinth API ${res.status} on ${method} ${pathName}: ${detail}${res.status === 401 ? " (check MODRINTH_TOKEN scopes)" : ""}`);
    }
    return data;
}
async function filePart(form, name, filePath) {
    const bytes = await readFile(filePath);
    form.append(name, new Blob([new Uint8Array(bytes)]), path.basename(filePath));
}
const extOf = (p) => path.extname(p).replace(/^\./, "").toLowerCase();
/** Wrap a tool handler so errors come back as MCP tool errors, not crashes. */
export async function toolResult(fn) {
    try {
        const data = await fn();
        return {
            content: [
                { type: "text", text: JSON.stringify(data, null, 2) },
            ],
        };
    }
    catch (err) {
        return {
            isError: true,
            content: [
                {
                    type: "text",
                    text: err instanceof Error ? err.message : String(err),
                },
            ],
        };
    }
}
const enc = encodeURIComponent;
export const api = {
    searchProjects(args) {
        return modrinthGet("/search", {
            query: args.query,
            facets: args.facets ? JSON.stringify(args.facets) : undefined,
            index: args.index,
            offset: args.offset,
            limit: args.limit,
        });
    },
    getProject(idOrSlug) {
        return modrinthGet(`/project/${enc(idOrSlug)}`);
    },
    listVersions(idOrSlug, args) {
        return modrinthGet(`/project/${enc(idOrSlug)}/version`, {
            loaders: args.loaders ? JSON.stringify(args.loaders) : undefined,
            game_versions: args.gameVersions
                ? JSON.stringify(args.gameVersions)
                : undefined,
            featured: args.featured,
        });
    },
    getVersion(id) {
        return modrinthGet(`/version/${enc(id)}`);
    },
    versionByHash(hash, algorithm) {
        return modrinthGet(`/version_file/${enc(hash)}`, { algorithm });
    },
    getUser(idOrUsername) {
        return modrinthGet(`/user/${enc(idOrUsername)}`);
    },
    getUserProjects(idOrUsername) {
        return modrinthGet(`/user/${enc(idOrUsername)}/projects`);
    },
    tags(type) {
        return modrinthGet(`/tag/${enc(type)}`);
    },
    statistics() {
        return modrinthGet("/statistics");
    },
    async createProject(data, iconPath) {
        const form = new FormData();
        form.append("data", JSON.stringify(data));
        if (iconPath)
            await filePart(form, "icon", iconPath);
        return modrinthRequest("POST", "/project", { form });
    },
    modifyProject(idOrSlug, data) {
        return modrinthRequest("PATCH", `/project/${enc(idOrSlug)}`, { json: data });
    },
    async createVersion(data, filePaths) {
        const parts = filePaths.map((_, i) => `file-${i}`);
        const form = new FormData();
        form.append("data", JSON.stringify({ ...data, file_parts: parts, primary_file: data.primary_file ?? parts[0] }));
        for (let i = 0; i < filePaths.length; i++)
            await filePart(form, parts[i], filePaths[i]);
        return modrinthRequest("POST", "/version", { form });
    },
    modifyVersion(id, data) {
        return modrinthRequest("PATCH", `/version/${enc(id)}`, { json: data });
    },
    async addVersionFiles(id, filePaths, fileTypes) {
        const parts = filePaths.map((_, i) => `file-${i}`);
        const form = new FormData();
        form.append("data", JSON.stringify({ file_parts: parts, ...(fileTypes ? { file_types: fileTypes.map((t, i) => ({ file_type: t, file_part: parts[i] })) } : {}) }));
        for (let i = 0; i < filePaths.length; i++)
            await filePart(form, parts[i], filePaths[i]);
        return modrinthRequest("POST", `/version/${enc(id)}/file`, { form });
    },
    uploadGallery(idOrSlug, filePath, opts) {
        return modrinthRequest("POST", `/project/${enc(idOrSlug)}/gallery`, { rawFile: filePath, params: { ext: extOf(filePath), featured: opts.featured ?? false, title: opts.title, description: opts.description, ordering: opts.ordering } });
    },
    changeIcon(idOrSlug, filePath) {
        return modrinthRequest("PATCH", `/project/${enc(idOrSlug)}/icon`, { rawFile: filePath, params: { ext: extOf(filePath) } });
    },
    followProject(idOrSlug, follow) {
        return modrinthRequest(follow ? "POST" : "DELETE", `/project/${enc(idOrSlug)}/follow`);
    },
    listNotifications(userId) {
        return modrinthGet(`/user/${enc(userId)}/notifications`);
    },
    deleteNotification(id) {
        return modrinthRequest("DELETE", `/notification/${enc(id)}`);
    },
    // ---- Full API coverage (all remaining v2 operations) ----
    request(method, pathName, opts = {}) {
        return modrinthRequest(method, pathName, opts);
    },
    get(pathName, params = {}) { return modrinthGet(pathName, params); },
    async rawUpload(method, pathName, filePath, params = {}) {
        return modrinthRequest(method, pathName, { rawFile: filePath, params: { ext: extOf(filePath), ...params } });
    },
};
