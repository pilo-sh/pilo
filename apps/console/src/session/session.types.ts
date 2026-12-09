export type AdminRole = 'owner' | 'admin' | 'read-only';

// Who is signed in, as GET /v1/admin/session answers: a person, without a role of their own.
export interface ConsoleSession {
  admin: { id: string; email: string; name: string };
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
}

export interface SetupInput {
  token: string;
  email: string;
  name: string;
  password: string;
}
