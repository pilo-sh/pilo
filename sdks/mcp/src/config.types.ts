/** What the server runs with, read from its environment. */
export interface McpConfig {
  /** The instance's API origin: HTTPS, or HTTP on the local machine only. */
  apiUrl: URL;
  /** The admin credential. Never logged, never in a tool result or an error, never on disk. */
  credential: string;
  /** Whether the tools that change something are offered at all. Off unless explicitly on. */
  allowWrites: boolean;
}

export type Environment = Readonly<Record<string, string | undefined>>;
