// GET /v1/admin/console: what the instance tells its console before anyone signs in.
export interface ConsoleSettings {
  // The platform API of an operated instance (ADR-022 § 3); null on a self-hosted one.
  platformUrl: string | null;
}

// A self-hosted instance: its own admins sign in with a password and manage the instance itself.
export interface SelfHostedMode {
  kind: 'self-hosted';
}

// An operated instance: developers sign in through the operator's platform, and each manages
// their applications, never the instance (ADR-022 § 8).
export interface CloudMode {
  kind: 'cloud';
  // The base address of the platform's API (docs/CONSOLE_PLATFORM.md).
  platformUrl: string;
}

export type ConsoleMode = SelfHostedMode | CloudMode;
