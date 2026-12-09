export type AdminRole = 'owner' | 'admin' | 'read-only';

// The signed-in admin, as GET /v1/admin/session answers.
export interface ConsoleSession {
  admin: { id: string; email: string; name: string; role: AdminRole };
  csrfToken: string;
  expiresAt: string;
}

// An application the signed-in person administers, and their role in it (GET /v1/admin/me). A
// self-hosted instance has one: the default application.
export interface AdminApplication {
  id: string;
  slug: string;
  name: string;
  role: AdminRole;
  default: boolean;
}

// GET /v1/admin/me: always a list of applications.
export interface AdminMe {
  id: string;
  email: string;
  name: string;
  applications: AdminApplication[];
  // False for a developer the platform signs in (cloud mode): they have no password here.
  passwordSignIn: boolean;
}

// GET /v1/admin/console: the platform API of the console's cloud mode (ADR-022 § 3). Null: a
// self-hosted instance, whose console signs its admins in itself.
export interface ConsoleSettings {
  platformUrl: string | null;
}

export interface SetupInput {
  token: string;
  email: string;
  name: string;
  password: string;
}
