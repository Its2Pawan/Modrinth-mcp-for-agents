/**
 * Modrinth API v2 client.
 * Docs: https://docs.modrinth.com/api/
 * Auth is optional: set MODRINTH_TOKEN (personal access token) for private data.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
const tokenCtx = new AsyncLocalStorage<string>();
export const runWithModrinthToken = <T>(token: string|undefined, fn: () => Promise<T>) => token ? tokenCtx.run(token, fn) : fn();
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
] as const;

export type HeaderBag = Record<string, string | string[] | undefined>;

export function normalizeTokenValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  const token = raw.trim().replace(/^Bearer\s+/i, "").trim();
  return token || undefined;
}

/** First non-empty Modrinth token from supported headers (never logged/stored). */
export function extractModrinthToken(headers: HeaderBag, excludeHeader?: string): string | undefined {
  const lower: HeaderBag = {};
  for (const [name, value] of Object.entries(headers || {})) lower[name.toLowerCase()] = value;
  for (const name of MODRINTH_TOKEN_HEADERS) {
    if (name === excludeHeader?.toLowerCase()) continue;
    const token = normalizeTokenValue(lower[name]);
    if (token) return token;
  }
  return undefined;
}

/**
 * If optional endpoint protection is enabled, find which supported header
 * carries MCP_BEARER_TOKEN so that value is not mistaken for a Modrinth token.
 * This lets a client send endpoint auth in Authorization and the Modrinth
 * token in x-api-key (or the reverse pair).
 */
export function findEndpointBearerHeader(headers: HeaderBag, endpointBearer: string | undefined): string | undefined {
  if (!endpointBearer) return undefined;
  const lower: HeaderBag = {};
  for (const [name, value] of Object.entries(headers || {})) lower[name.toLowerCase()] = value;
  for (const name of MODRINTH_TOKEN_HEADERS) {
    if (normalizeTokenValue(lower[name]) === endpointBearer) return name;
  }
  return undefined;
}

const API_BASE = process.env.MODRINTH_API_BASE ?? "https://api.modrinth.com/v2";
const USER_AGENT =
  process.env.MODRINTH_USER_AGENT ?? "Its2Pawan/modrinth-mcp/1.3.0";

export class ModrinthError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ModrinthError";
  }
}

export async function modrinthGet<T = unknown>(
  path: string,
  params: Record<string, string | number | boolean | undefined> = {},
): Promise<T> {
  const url = new URL(API_BASE.replace(/\/$/, "") + path);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const headers: Record<string, string> = {
    "User-Agent": USER_AGENT,
    Accept: "application/json",
  };
  const token = currentToken();
  if (token) headers.Authorization = token;

  let res: Response;
  try {
    res = await fetch(url, { headers });
  } catch (err) {
    throw new ModrinthError(
      0,
      `Network error calling Modrinth API: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const detail =
      data && typeof data === "object" && "description" in data
        ? String((data as Record<string, unknown>).description)
        : typeof data === "string"
          ? data
          : res.statusText;
    const hint =
      res.status === 401
        ? " (check MODRINTH_TOKEN / token scopes)"
        : res.status === 404
          ? " (not found — check the id/slug/username/hash)"
          : res.status === 429
            ? ` (rate limited, reset in ${res.headers.get("x-ratelimit-reset") ?? "?"}s)`
            : "";
    throw new ModrinthError(
      res.status,
      `Modrinth API ${res.status} on ${path}: ${detail}${hint}`,
    );
  }
  return data as T;
}

export function requireAuth() {
  if (!currentToken()) throw new ModrinthError(401, "Auth required: send your own token per-request in x-api-key header (also accepted: api-key, x-api-token, x-auth-token, Authorization, X-Modrinth-Token), or set MODRINTH_TOKEN env.");
}
export function requireWrite(confirm: boolean) {
  if (!currentToken()) throw new ModrinthError(401, "Write blocked: no Modrinth token. Send your own token per-request in x-api-key header (also accepted: api-key, x-api-token, x-auth-token, Authorization, X-Modrinth-Token), or set MODRINTH_TOKEN env.");
  if (confirm !== true) throw new ModrinthError(400, "Write blocked: pass confirm=true only after the user explicitly approves this exact change.");
}

export async function modrinthRequest<T = unknown>(method: string, pathName: string, opts: { params?: Record<string,string|number|boolean|undefined>; json?: unknown; form?: FormData; rawFile?: string } = {}): Promise<T> {
  const url = new URL(API_BASE.replace(/\/$/, "") + pathName);
  for (const [k,v] of Object.entries(opts.params ?? {})) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  const headers: Record<string,string> = { "User-Agent": USER_AGENT, Accept: "application/json" };
  if (currentToken()) headers.Authorization = currentToken()!;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.rawFile) { body = new Uint8Array(await readFile(opts.rawFile)); headers["Content-Type"] = "application/octet-stream"; }
  else if (opts.json !== undefined) { body = JSON.stringify(opts.json); headers["Content-Type"] = "application/json"; }
  const res = await fetch(url, { method, headers, body });
  const text = await res.text();
  let data: unknown = text || { ok: true, status: res.status };
  if (text) { try { data = JSON.parse(text); } catch {} }
  if (!res.ok) {
    const detail = data && typeof data === "object" && "description" in data ? String((data as any).description) : typeof data === "string" ? data : res.statusText;
    throw new ModrinthError(res.status, `Modrinth API ${res.status} on ${method} ${pathName}: ${detail}${res.status===401?" (check MODRINTH_TOKEN scopes)":""}`);
  }
  return data as T;
}

async function filePart(form: FormData, name: string, filePath: string) {
  const bytes = await readFile(filePath);
  form.append(name, new Blob([new Uint8Array(bytes)]), path.basename(filePath));
}
const extOf = (p: string) => path.extname(p).replace(/^\./, "").toLowerCase();

/** Wrap a tool handler so errors come back as MCP tool errors, not crashes. */
export async function toolResult(fn: () => Promise<unknown>) {
  try {
    const data = await fn();
    return {
      content: [
        { type: "text" as const, text: JSON.stringify(data, null, 2) },
      ],
    };
  } catch (err) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: err instanceof Error ? err.message : String(err),
        },
      ],
    };
  }
}

const enc = encodeURIComponent;

export const api = {
  searchProjects(args: {
    query?: string;
    facets?: string[][];
    index?: string;
    offset?: number;
    limit?: number;
  }) {
    return modrinthGet("/search", {
      query: args.query,
      facets: args.facets ? JSON.stringify(args.facets) : undefined,
      index: args.index,
      offset: args.offset,
      limit: args.limit,
    });
  },

  getProject(idOrSlug: string) {
    return modrinthGet(`/project/${enc(idOrSlug)}`);
  },

  listVersions(
    idOrSlug: string,
    args: { loaders?: string[]; gameVersions?: string[]; featured?: boolean },
  ) {
    return modrinthGet(`/project/${enc(idOrSlug)}/version`, {
      loaders: args.loaders ? JSON.stringify(args.loaders) : undefined,
      game_versions: args.gameVersions
        ? JSON.stringify(args.gameVersions)
        : undefined,
      featured: args.featured,
    });
  },

  getVersion(id: string) {
    return modrinthGet(`/version/${enc(id)}`);
  },

  versionByHash(hash: string, algorithm: "sha1" | "sha512") {
    return modrinthGet(`/version_file/${enc(hash)}`, { algorithm });
  },

  getUser(idOrUsername: string) {
    return modrinthGet(`/user/${enc(idOrUsername)}`);
  },

  getUserProjects(idOrUsername: string) {
    return modrinthGet(`/user/${enc(idOrUsername)}/projects`);
  },

  tags(type: string) {
    return modrinthGet(`/tag/${enc(type)}`);
  },

  statistics() {
    return modrinthGet("/statistics");
  },

  async createProject(data: Record<string, unknown>, iconPath?: string) {
    const form = new FormData();
    form.append("data", JSON.stringify(data));
    if (iconPath) await filePart(form, "icon", iconPath);
    return modrinthRequest("POST", "/project", { form });
  },
  modifyProject(idOrSlug: string, data: Record<string, unknown>) {
    return modrinthRequest("PATCH", `/project/${enc(idOrSlug)}`, { json: data });
  },
  async createVersion(data: Record<string, unknown>, filePaths: string[]) {
    const parts = filePaths.map((_, i) => `file-${i}`);
    const form = new FormData();
    form.append("data", JSON.stringify({ ...data, file_parts: parts, primary_file: (data.primary_file as string) ?? parts[0] }));
    for (let i = 0; i < filePaths.length; i++) await filePart(form, parts[i], filePaths[i]);
    return modrinthRequest("POST", "/version", { form });
  },
  modifyVersion(id: string, data: Record<string, unknown>) {
    return modrinthRequest("PATCH", `/version/${enc(id)}`, { json: data });
  },
  async addVersionFiles(id: string, filePaths: string[], fileTypes?: string[]) {
    const parts = filePaths.map((_, i) => `file-${i}`);
    const form = new FormData();
    form.append("data", JSON.stringify({ file_parts: parts, ...(fileTypes ? { file_types: fileTypes.map((t,i)=>({file_type:t, file_part:parts[i]})) } : {}) }));
    for (let i = 0; i < filePaths.length; i++) await filePart(form, parts[i], filePaths[i]);
    return modrinthRequest("POST", `/version/${enc(id)}/file`, { form });
  },
  uploadGallery(idOrSlug: string, filePath: string, opts: { featured?: boolean; title?: string; description?: string; ordering?: number }) {
    return modrinthRequest("POST", `/project/${enc(idOrSlug)}/gallery`, { rawFile: filePath, params: { ext: extOf(filePath), featured: opts.featured ?? false, title: opts.title, description: opts.description, ordering: opts.ordering } });
  },
  changeIcon(idOrSlug: string, filePath: string) {
    return modrinthRequest("PATCH", `/project/${enc(idOrSlug)}/icon`, { rawFile: filePath, params: { ext: extOf(filePath) } });
  },
  followProject(idOrSlug: string, follow: boolean) {
    return modrinthRequest(follow ? "POST" : "DELETE", `/project/${enc(idOrSlug)}/follow`);
  },
  listNotifications(userId: string) {
    return modrinthGet(`/user/${enc(userId)}/notifications`);
  },
  deleteNotification(id: string) {
    return modrinthRequest("DELETE", `/notification/${enc(id)}`);
  },

  // ---- Full API coverage (all remaining v2 operations) ----
  request(method: string, pathName: string, opts: { params?: Record<string,string|number|boolean|undefined>; json?: unknown; rawFile?: string } = {}) {
    return modrinthRequest(method, pathName, opts);
  },
  get(pathName: string, params: Record<string,string|number|boolean|undefined> = {}) { return modrinthGet(pathName, params); },
  async rawUpload(method: string, pathName: string, filePath: string, params: Record<string,string|number|boolean|undefined> = {}) {
    return modrinthRequest(method, pathName, { rawFile: filePath, params: { ext: extOf(filePath), ...params } });
  },
};
