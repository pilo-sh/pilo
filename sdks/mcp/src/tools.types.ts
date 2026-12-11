import type { AdminClient } from './admin-client.types.js';
import type { TOOL_SPECS } from './tools.constants.js';

export type ToolName = keyof typeof TOOL_SPECS;

/** What a tool answers over MCP. */
export interface ToolResult {
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

/** What MCP says of a tool's behaviour: hints for the client, never a security boundary. */
export interface ToolHints {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

/** A tool's public description: what the assistant and the person see before calling it. */
export interface ToolSpec {
  title: string;
  description: string;
  /** Offered only with PILO_MCP_ALLOW_WRITES. */
  write: boolean;
  /** Whether its result holds personal data (emails, names). */
  personalData: boolean;
  /** The admin operations it calls (`METHOD /path`), which give the scopes it needs. */
  routes: readonly string[];
  hints: ToolHints;
}

/** What a tool's handler reaches. */
export interface ToolContext {
  client: AdminClient;
}

/** A page of a list, as every list tool answers it. */
export interface Page<Item> {
  items: Item[];
  nextCursor: string | null;
}

/** The server's dependencies, replaced in tests. */
export interface ServerDependencies {
  fetch?: typeof fetch;
  /** Where the server's own messages go (stderr in production): never stdout, the protocol. */
  log?: (message: string) => void;
}
