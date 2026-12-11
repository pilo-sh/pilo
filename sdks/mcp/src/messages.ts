import type { McpConfig } from './config.types.js';

/** What the server says at start, on stderr: where it points and whether it may write. */
export function startupMessage(config: McpConfig): string {
  const writes = config.allowWrites
    ? 'writes ON (PILO_MCP_ALLOW_WRITES)'
    : 'read-only (set PILO_MCP_ALLOW_WRITES=true to allow writes)';
  return `pilo-mcp: serving ${config.apiUrl.origin} over stdio, ${writes}`;
}
