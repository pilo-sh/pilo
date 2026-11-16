export type ConsoleLocale = 'en' | 'fr';

// What a health check found: unknown until it answered.
export type CheckState = 'unknown' | 'operational' | 'down';

export interface InstanceHealth {
  api: CheckState;
  database: CheckState;
  checkedAt: Date | null;
}

export type AdminRole = 'owner' | 'admin' | 'read-only';

// The signed-in admin, as GET /v1/admin/session answers.
export interface ConsoleSession {
  admin: { id: string; email: string; name: string; role: AdminRole };
  csrfToken: string;
  expiresAt: string;
}

// How a console call ended: the API's error code and the fields it refused, when it failed.
export type ApiOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string | undefined; fields: string[] };
