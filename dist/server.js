#!/usr/bin/env node
/**
 * modrinth-mcp — Modrinth API MCP server (stdio) by Its2Pawan.
 * Works with Claude Code, Gemini CLI, Muse and any MCP client.
 * Optional auth: MODRINTH_TOKEN env (personal access token from modrinth.com settings).
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { api, requireAuth, requireWrite, toolResult } from "./modrinth.js";
export function createServer() {
    const server = new McpServer({ name: "modrinth-mcp", version: "1.3.0" });
    const confirm = z.boolean().describe("Must be true only after user explicitly approves this exact write");
    const dataObj = z.record(z.string(), z.unknown()).describe("Modrinth API data object; see docs.modrinth.com/api");
    server.registerTool("search_projects", {
        title: "Search Modrinth projects",
        description: "Search Modrinth projects (mods, modpacks, resource packs, shaders, plugins, datapacks). " +
            "Facets filter results, e.g. [[\"project_type:mod\"],[\"categories:fabric\"],[\"versions:1.21.1\"]]. " +
            "Facet groups are ANDed, values inside a group are ORed.",
        inputSchema: {
            query: z.string().optional().describe("Search text, e.g. 'sodium'"),
            facets: z
                .array(z.array(z.string()))
                .optional()
                .describe('Facet groups, e.g. [["project_type:mod"],["categories:fabric"],["versions:1.21.1"],["license:mit"]]'),
            index: z
                .enum(["relevance", "downloads", "follows", "newest", "updated"])
                .optional()
                .describe("Sort order (default relevance)"),
            offset: z.number().int().min(0).optional().describe("Pagination offset"),
            limit: z
                .number()
                .int()
                .min(1)
                .max(100)
                .optional()
                .describe("Results per page, max 100 (default 10)"),
        },
    }, async (args) => toolResult(() => api.searchProjects(args)));
    server.registerTool("get_project", {
        title: "Get Modrinth project",
        description: "Get full details of one Modrinth project by its ID (8-char) or slug, e.g. 'sodium' or 'AANobbMI'.",
        inputSchema: {
            id_or_slug: z.string().describe("Project ID or slug"),
        },
    }, async ({ id_or_slug }) => toolResult(() => api.getProject(id_or_slug)));
    server.registerTool("list_versions", {
        title: "List project versions",
        description: "List versions/files of a Modrinth project, optionally filtered by loaders and game versions. " +
            "Each version includes downloadable files with URLs and hashes.",
        inputSchema: {
            id_or_slug: z.string().describe("Project ID or slug"),
            loaders: z
                .array(z.string())
                .optional()
                .describe("e.g. ['fabric','forge','neoforge','quilt','paper']"),
            game_versions: z
                .array(z.string())
                .optional()
                .describe("e.g. ['1.21.1','1.20.1']"),
            featured: z
                .boolean()
                .optional()
                .describe("Only featured versions when true"),
        },
    }, async ({ id_or_slug, loaders, game_versions, featured }) => toolResult(() => api.listVersions(id_or_slug, {
        loaders,
        gameVersions: game_versions,
        featured,
    })));
    server.registerTool("get_version", {
        title: "Get Modrinth version",
        description: "Get one version by its version ID, including files and dependencies.",
        inputSchema: {
            id: z.string().describe("Version ID (8-char)"),
        },
    }, async ({ id }) => toolResult(() => api.getVersion(id)));
    server.registerTool("version_by_hash", {
        title: "Get version by file hash",
        description: "Identify which Modrinth version a file belongs to, using its SHA-1 or SHA-512 hash. " +
            "Useful to check what mod jar a user has.",
        inputSchema: {
            hash: z.string().describe("File hash (hex)"),
            algorithm: z
                .enum(["sha1", "sha512"])
                .optional()
                .describe("Hash algorithm (default sha1)"),
        },
    }, async ({ hash, algorithm }) => toolResult(() => api.versionByHash(hash, algorithm ?? "sha1")));
    server.registerTool("get_user", {
        title: "Get Modrinth user",
        description: "Get a Modrinth user profile by user ID or username.",
        inputSchema: {
            id_or_username: z.string().describe("User ID or username"),
        },
    }, async ({ id_or_username }) => toolResult(() => api.getUser(id_or_username)));
    server.registerTool("get_user_projects", {
        title: "List a user's projects",
        description: "List all projects owned by a Modrinth user (by ID or username).",
        inputSchema: {
            id_or_username: z.string().describe("User ID or username"),
        },
    }, async ({ id_or_username }) => toolResult(() => api.getUserProjects(id_or_username)));
    server.registerTool("tags", {
        title: "List Modrinth tags",
        description: "List valid tag values: category, loader, game_version, license, donation_platform, " +
            "report_type, project_type or side_type. Use these values in search facets/filters.",
        inputSchema: {
            type: z
                .enum([
                "category",
                "loader",
                "game_version",
                "license",
                "donation_platform",
                "report_type",
                "project_type",
                "side_type",
            ])
                .describe("Tag type to list"),
        },
    }, async ({ type }) => toolResult(() => api.tags(type)));
    server.registerTool("statistics", {
        title: "Modrinth statistics",
        description: "Site-wide Modrinth statistics: total projects, versions, files, authors and downloads.",
        inputSchema: {},
    }, async () => toolResult(() => api.statistics()));
    // ---- Write tools: MODRINTH_TOKEN + confirm=true required ----
    server.registerTool("create_project", { title: "Create Modrinth project", description: "WRITE. Create own project. data needs slug,title,description,body,categories,client_side,server_side,project_type,license_id etc. Optional local icon_path.", inputSchema: { data: dataObj, icon_path: z.string().optional().describe("Optional local icon image path (stdio/local mode only)"), confirm } }, async ({ data, icon_path, confirm }) => toolResult(async () => { requireWrite(confirm); return api.createProject(data, icon_path); }));
    server.registerTool("modify_project", { title: "Modify Modrinth project", description: "WRITE. Edit own project fields (title, description, body, categories, license, links, requested_status...).", inputSchema: { id_or_slug: z.string().describe("Project ID or slug"), data: dataObj, confirm } }, async ({ id_or_slug, data, confirm }) => toolResult(async () => { requireWrite(confirm); return api.modifyProject(id_or_slug, data); }));
    server.registerTool("create_version", { title: "Upload Modrinth version", description: "WRITE. Upload version files from local paths. data needs project_id,name,version_number,game_versions,loaders,version_type,dependencies,changelog.", inputSchema: { data: dataObj, file_paths: z.array(z.string()).min(1).describe("Local file paths to upload (stdio/local mode only)"), confirm } }, async ({ data, file_paths, confirm }) => toolResult(async () => { requireWrite(confirm); return api.createVersion(data, file_paths); }));
    server.registerTool("modify_version", { title: "Modify Modrinth version", description: "WRITE. Edit own version metadata.", inputSchema: { id: z.string().describe("Version ID (8-character)"), data: dataObj, confirm } }, async ({ id, data, confirm }) => toolResult(async () => { requireWrite(confirm); return api.modifyVersion(id, data); }));
    server.registerTool("add_version_files", { title: "Add files to version", description: "WRITE. Upload extra files (sources/dev/javadoc/resource pack) to own version.", inputSchema: { id: z.string().describe("Version ID (8-character)"), file_paths: z.array(z.string()).min(1).describe("Local file paths to upload (stdio/local mode only)"), file_types: z.array(z.string()).optional().describe("Optional file type per file, e.g. sources, dev, javadoc, resource-pack"), confirm } }, async ({ id, file_paths, file_types, confirm }) => toolResult(async () => { requireWrite(confirm); return api.addVersionFiles(id, file_paths, file_types); }));
    server.registerTool("upload_gallery", { title: "Upload gallery image", description: "WRITE. Upload local image to own project gallery.", inputSchema: { id_or_slug: z.string().describe("Project ID or slug"), file_path: z.string().describe("Local image path (stdio/local mode only)"), featured: z.boolean().optional().describe("Feature this image in the gallery"), title: z.string().optional().describe("Gallery image title"), description: z.string().optional().describe("Gallery image description"), ordering: z.number().int().optional().describe("Display order in the gallery"), confirm } }, async ({ id_or_slug, file_path, featured, title, description, ordering, confirm }) => toolResult(async () => { requireWrite(confirm); return api.uploadGallery(id_or_slug, file_path, { featured, title, description, ordering }); }));
    server.registerTool("change_icon", { title: "Change project icon", description: "WRITE. Upload local image as own project icon.", inputSchema: { id_or_slug: z.string().describe("Project ID or slug"), file_path: z.string().describe("Local image path (stdio/local mode only)"), confirm } }, async ({ id_or_slug, file_path, confirm }) => toolResult(async () => { requireWrite(confirm); return api.changeIcon(id_or_slug, file_path); }));
    server.registerTool("follow_project", { title: "Follow/unfollow project", description: "WRITE. follow=true follow, false unfollow.", inputSchema: { id_or_slug: z.string().describe("Project ID or slug"), follow: z.boolean().describe("true to follow, false to unfollow"), confirm } }, async ({ id_or_slug, follow, confirm }) => toolResult(async () => { requireWrite(confirm); return api.followProject(id_or_slug, follow); }));
    server.registerTool("list_notifications", { title: "List notifications", description: "AUTH. List own notifications by user ID (token required).", inputSchema: { user_id: z.string().describe("Your Modrinth user ID") } }, async ({ user_id }) => toolResult(async () => { requireWrite(true); return api.listNotifications(user_id); }));
    server.registerTool("delete_notification", { title: "Delete notification", description: "WRITE. Delete/mark-read own notification by ID.", inputSchema: { id: z.string().describe("Notification ID"), confirm } }, async ({ id, confirm }) => toolResult(async () => { requireWrite(confirm); return api.deleteNotification(id); }));
    // ---- Full Modrinth API v2 coverage: every remaining operation ----
    // Reads are public unless marked AUTH (token required).
    // Every WRITE/DELETE needs a per-request Modrinth token (x-api-key recommended;
    // api-key/x-api-token/x-auth-token/Authorization/X-Modrinth-Token also accepted,
    // or MODRINTH_TOKEN env for local stdio) + confirm=true.
    const enc = encodeURIComponent;
    const idsJson = (ids) => JSON.stringify(ids);
    function read(name, title, description, schema, fn) {
        server.registerTool(name, { title, description, inputSchema: schema }, async (a) => toolResult(() => fn(a)));
    }
    function authRead(name, title, description, schema, fn) {
        server.registerTool(name, { title, description: "AUTH (token required). " + description, inputSchema: schema }, async (a) => toolResult(async () => { requireAuth(); return fn(a); }));
    }
    function write(name, title, description, schema, fn) {
        server.registerTool(name, { title, description: "WRITE (token + confirm=true required). " + description, inputSchema: { ...schema, confirm } }, async (a) => toolResult(async () => { requireWrite(a.confirm); return fn(a); }));
    }
    const idSlug = z.string().describe("Project ID or slug");
    const userId = z.string().describe("User ID or username");
    const idStr = z.string().describe("Modrinth ID (8-character)");
    const idsArr = z.array(z.string()).min(1).describe("List of IDs (or slugs/usernames where the tool accepts them)");
    const hashesArr = z.array(z.string()).min(1).describe("List of file hashes (hex)");
    const hashStr = z.string().describe("File hash (hex)");
    const algo = z.enum(["sha1", "sha512"]).optional().describe("Hash algorithm (default sha1)");
    const loadersArr = z.array(z.string()).optional().describe("Loaders to filter by, e.g. ['fabric','forge','paper']");
    const gameVersArr = z.array(z.string()).optional().describe("Game versions to filter by, e.g. ['1.21.1']");
    const filePath = z.string().describe("Local file path (stdio/local mode only; hosted endpoint cannot read your disk)");
    // Projects
    read("get_projects", "Get multiple projects", "Get many projects by IDs/slugs at once.", { ids: idsArr }, a => api.get("/projects", { ids: idsJson(a.ids) }));
    read("get_project_dependencies", "Project dependencies", "All dependencies of a project (projects + versions).", { id_or_slug: idSlug }, a => api.get(`/project/${enc(a.id_or_slug)}/dependencies`));
    read("check_project", "Check project validity", "Check if a project ID/slug exists and is valid.", { id_or_slug: idSlug }, a => api.get(`/project/${enc(a.id_or_slug)}/check`));
    read("random_projects", "Random projects", "Get random projects.", { count: z.number().int().min(1).max(100).optional().describe("How many random projects (default 10, max 100)") }, a => api.get("/projects_random", { count: a.count ?? 10 }));
    read("get_project_team", "Project team members", "Members of a project's team.", { id_or_slug: idSlug }, a => api.get(`/project/${enc(a.id_or_slug)}/members`));
    write("patch_projects", "Modify multiple projects", "Edit many own projects with same fields.", { ids: idsArr, data: dataObj }, a => api.request("PATCH", "/projects", { params: { ids: idsJson(a.ids) }, json: a.data }));
    write("delete_project", "Delete project", "DELETE own project permanently.", { id_or_slug: idSlug }, a => api.request("DELETE", `/project/${enc(a.id_or_slug)}`));
    write("delete_project_icon", "Delete project icon", "Remove own project icon.", { id_or_slug: idSlug }, a => api.request("DELETE", `/project/${enc(a.id_or_slug)}/icon`));
    write("modify_gallery_image", "Modify gallery image", "Edit gallery image metadata (url required in data: url, featured, title, description, ordering).", { id_or_slug: idSlug, data: dataObj }, a => api.request("PATCH", `/project/${enc(a.id_or_slug)}/gallery`, { json: a.data }));
    write("delete_gallery_image", "Delete gallery image", "Delete gallery image by its URL.", { id_or_slug: idSlug, url: z.string().describe("Gallery image URL to delete") }, a => api.request("DELETE", `/project/${enc(a.id_or_slug)}/gallery`, { params: { url: a.url } }));
    write("schedule_project", "Schedule project", "Schedule a project status change (data: time, requested_status).", { id_or_slug: idSlug, data: dataObj }, a => api.request("POST", `/project/${enc(a.id_or_slug)}/schedule`, { json: a.data }));
    // Versions
    read("get_versions", "Get multiple versions", "Get many versions by IDs at once.", { ids: idsArr }, a => api.get("/versions", { ids: idsJson(a.ids) }));
    read("get_version_by_number", "Get version by number", "Get a project version by version ID or version number.", { id_or_slug: idSlug, version: z.string().describe("Version ID or version number, e.g. 1.0.0") }, a => api.get(`/project/${enc(a.id_or_slug)}/version/${enc(a.version)}`));
    write("delete_version", "Delete version", "DELETE own version permanently.", { id: idStr }, a => api.request("DELETE", `/version/${enc(a.id)}`));
    write("schedule_version", "Schedule version", "Schedule a version status change (data: time, requested_status).", { id: idStr, data: dataObj }, a => api.request("POST", `/version/${enc(a.id)}/schedule`, { json: a.data }));
    // Version files (hash lookup / update checking)
    read("versions_from_hashes", "Versions from hashes", "Identify many files by hash at once. Public read (POST lookup, no token needed).", { hashes: hashesArr, algorithm: algo }, a => api.request("POST", "/version_files", { json: { hashes: a.hashes, algorithm: a.algorithm ?? "sha1" } }));
    read("latest_version_from_hash", "Latest version from hash", "Newest version for a file hash, filtered by loaders/game_versions. Public read (POST lookup, no token needed).", { hash: hashStr, algorithm: algo, loaders: loadersArr, game_versions: gameVersArr }, a => api.request("POST", `/version_file/${enc(a.hash)}/update`, { params: { algorithm: a.algorithm ?? "sha1" }, json: { loaders: a.loaders ?? [], game_versions: a.game_versions ?? [] } }));
    read("latest_versions_from_hashes", "Latest versions from hashes", "Newest versions for many file hashes, filtered by loaders/game_versions. Public read (POST lookup, no token needed).", { hashes: hashesArr, algorithm: algo, loaders: loadersArr, game_versions: gameVersArr }, a => api.request("POST", "/version_files/update", { json: { hashes: a.hashes, algorithm: a.algorithm ?? "sha1", loaders: a.loaders ?? [], game_versions: a.game_versions ?? [] } }));
    write("delete_file_by_hash", "Delete version file", "DELETE a version file by its hash.", { hash: hashStr, algorithm: algo }, a => api.request("DELETE", `/version_file/${enc(a.hash)}`, { params: { algorithm: a.algorithm ?? "sha1" } }));
    // Users
    read("get_users", "Get multiple users", "Get many users by IDs/usernames at once.", { ids: idsArr }, a => api.get("/users", { ids: idsJson(a.ids) }));
    authRead("get_me", "Get own user", "User profile from the auth token.", {}, () => api.get("/user"));
    authRead("get_followed_projects", "Followed projects", "Projects a user follows.", { id_or_username: userId }, a => api.get(`/user/${enc(a.id_or_username)}/follows`));
    write("modify_user", "Modify user", "Edit own profile (username, email, bio, payout data...).", { id_or_username: userId, data: dataObj }, a => api.request("PATCH", `/user/${enc(a.id_or_username)}`, { json: a.data }));
    write("change_user_icon", "Change user avatar", "Upload local image as own avatar.", { id_or_username: userId, file_path: filePath }, a => api.rawUpload("PATCH", `/user/${enc(a.id_or_username)}/icon`, a.file_path));
    write("delete_user_icon", "Delete user avatar", "Remove own avatar.", { id_or_username: userId }, a => api.request("DELETE", `/user/${enc(a.id_or_username)}/icon`));
    authRead("payout_history", "Payout history", "Own payout history.", { id_or_username: userId }, a => api.get(`/user/${enc(a.id_or_username)}/payouts`));
    write("withdraw_payout", "Withdraw payout", "Withdraw own payout balance. Fees may be withheld; read Modrinth frontend warnings first.", { id_or_username: userId, data: dataObj.optional() }, a => api.request("POST", `/user/${enc(a.id_or_username)}/payouts`, { json: a.data ?? {} }));
    // Notifications
    authRead("get_notifications", "Get notifications by IDs", "Get specific notifications by IDs.", { ids: idsArr }, a => api.get("/notifications", { ids: idsJson(a.ids) }));
    authRead("get_notification", "Get notification", "Get one notification by ID.", { id: idStr }, a => api.get(`/notification/${enc(a.id)}`));
    write("read_notification", "Mark notification read", "Mark one notification as read.", { id: idStr }, a => api.request("PATCH", `/notification/${enc(a.id)}`));
    write("read_notifications", "Mark notifications read", "Mark many notifications as read.", { ids: idsArr }, a => api.request("PATCH", "/notifications", { params: { ids: idsJson(a.ids) } }));
    write("delete_notifications", "Delete notifications", "Delete many notifications by IDs.", { ids: idsArr }, a => api.request("DELETE", "/notifications", { params: { ids: idsJson(a.ids) } }));
    // Threads & reports
    authRead("get_threads", "Get threads by IDs", "Get threads by IDs.", { ids: idsArr }, a => api.get("/threads", { ids: idsJson(a.ids) }));
    authRead("get_thread", "Get thread", "Get one thread with messages.", { id: idStr }, a => api.get(`/thread/${enc(a.id)}`));
    write("send_thread_message", "Send thread message", "Send a message in a thread (data: body, replying_to optional).", { id: idStr, data: dataObj }, a => api.request("POST", `/thread/${enc(a.id)}`, { json: a.data }));
    write("delete_thread_message", "Delete thread message", "Delete own thread message.", { id: idStr }, a => api.request("DELETE", `/message/${enc(a.id)}`));
    write("submit_report", "Submit report", "Report a project/user/version (data: report_type, item_id, item_type, body).", { data: dataObj }, a => api.request("POST", "/report", { json: a.data }));
    authRead("get_reports", "Get reports by IDs", "Get reports by IDs.", { ids: idsArr }, a => api.get("/reports", { ids: idsJson(a.ids) }));
    authRead("get_report", "Get report", "Get one report.", { id: idStr }, a => api.get(`/report/${enc(a.id)}`));
    authRead("get_open_reports", "Open reports", "List open reports (moderation).", { count: z.number().int().optional().describe("How many reports to return"), offset: z.number().int().optional().describe("Pagination offset") }, a => api.get("/report", { count: a.count, offset: a.offset }));
    write("modify_report", "Modify report", "Edit/close a report (data: closed etc.).", { id: idStr, data: dataObj }, a => api.request("PATCH", `/report/${enc(a.id)}`, { json: a.data }));
    // Teams
    read("get_teams", "Get multiple teams", "Get members of many teams by team IDs.", { ids: idsArr }, a => api.get("/teams", { ids: idsJson(a.ids) }));
    read("get_team_members", "Team members", "Members of a team.", { team_id: idStr }, a => api.get(`/team/${enc(a.team_id)}/members`));
    write("add_team_member", "Add team member", "Invite a user to own team (data: user_id, role, permissions, payouts_split).", { team_id: idStr, data: dataObj }, a => api.request("POST", `/team/${enc(a.team_id)}/members`, { json: a.data }));
    write("modify_team_member", "Modify team member", "Edit a team member role/permissions/payouts_split.", { team_id: idStr, user_id: idStr, data: dataObj }, a => api.request("PATCH", `/team/${enc(a.team_id)}/members/${enc(a.user_id)}`, { json: a.data }));
    write("delete_team_member", "Remove team member", "Remove a member from own team.", { team_id: idStr, user_id: idStr }, a => api.request("DELETE", `/team/${enc(a.team_id)}/members/${enc(a.user_id)}`));
    write("join_team", "Join team", "Accept a team invite / join a team.", { team_id: idStr }, a => api.request("POST", `/team/${enc(a.team_id)}/join`));
    write("transfer_team_ownership", "Transfer team ownership", "Transfer team ownership to another member (data: user_id).", { team_id: idStr, data: dataObj }, a => api.request("PATCH", `/team/${enc(a.team_id)}/owner`, { json: a.data }));
    // Tags & misc
    read("license_text", "License text", "Full text of a license by SPDX id, e.g. MIT.", { id: z.string().describe("SPDX license ID, e.g. MIT") }, a => api.get(`/tag/license/${enc(a.id)}`));
    read("forge_updates", "Forge updates JSON", "Forge update-checker JSON for a project.", { id_or_slug: idSlug }, a => api.get(`/updates/${enc(a.id_or_slug)}/forge_updates.json`));
    return server;
}
