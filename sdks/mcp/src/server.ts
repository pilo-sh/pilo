import { McpServer } from '@modelcontextprotocol/server';
import { createAdminClient } from './admin-client.js';
import type { McpConfig } from './config.types.js';
import { SERVER_NAME, SERVER_VERSION } from './tools.constants.js';
import { registerTools } from './tools.js';
import type { ServerDependencies } from './tools.types.js';

/**
 * The MCP server of one Pilo application: the read tools, and the write tools only when the
 * configuration allows them. Transport-agnostic: `main.ts` serves it over stdio, tests over an
 * in-memory pair.
 */
export function createPiloMcpServer(
  config: McpConfig,
  dependencies: ServerDependencies = {},
): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  const client = createAdminClient({
    apiUrl: config.apiUrl,
    credential: config.credential,
    ...(dependencies.fetch ? { fetch: dependencies.fetch } : {}),
  });
  registerTools(server, client, {
    credential: config.credential,
    allowWrites: config.allowWrites,
  });
  return server;
}
