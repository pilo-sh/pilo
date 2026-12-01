export type AdminRole = 'owner' | 'admin' | 'read-only';

// The signed-in admin, as GET /v1/admin/session answers.
export interface ConsoleSession {
  admin: { id: string; email: string; name: string; role: AdminRole };
  csrfToken: string;
  expiresAt: string;
}

export interface SetupInput {
  token: string;
  email: string;
  name: string;
  password: string;
}
