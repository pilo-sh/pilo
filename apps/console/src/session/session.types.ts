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
  // False for someone who signs in elsewhere (Pilo Cloud) and has no password here.
  passwordSignIn: boolean;
}

// GET /v1/admin/console: where a visitor without a session signs in. Null: this console's own
// sign-in page (self-hosted).
export interface ConsoleSignIn {
  signInUrl: string | null;
}

export interface SetupInput {
  token: string;
  email: string;
  name: string;
  password: string;
}
