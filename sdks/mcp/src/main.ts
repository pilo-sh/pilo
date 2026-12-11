#!/usr/bin/env node
// Entry point: `pilo-mcp`, started by an MCP client (Claude Code, Claude Desktop…) over stdio.
// stdout is the protocol: the server's own messages go to stderr, and never quote the credential.
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { ConfigError, loadConfig } from './config.js';
import type { McpConfig } from './config.types.js';
import { startupMessage } from './messages.js';
import { createPiloMcpServer } from './server.js';

function configuration(): McpConfig {
  try {
    return loadConfig(process.env);
  } catch (error) {
    const reason = error instanceof ConfigError ? error.message : 'invalid configuration';
    process.stderr.write(`pilo-mcp: ${reason}\n`);
    process.exit(1);
  }
}

function main(): void {
  const config = configuration();
  serveStdio(() => createPiloMcpServer(config), {
    onerror: () => process.stderr.write('pilo-mcp: a protocol error occurred\n'),
  });
  process.stderr.write(`${startupMessage(config)}\n`);
}

main();
