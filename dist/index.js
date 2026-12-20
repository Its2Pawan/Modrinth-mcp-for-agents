#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
const server = createServer();
async function main() { await server.connect(new StdioServerTransport()); console.error("modrinth-mcp running on stdio (by Its2Pawan)"); }
main().catch((e) => { console.error(e); process.exit(1); });
