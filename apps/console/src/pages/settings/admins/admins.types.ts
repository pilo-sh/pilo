import type { AdminRole } from '@/session/session.types';

// An admin of the instance, as GET /v1/admin/admins lists them.
export interface InstanceAdmin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  createdAt: string;
  lastSignedInAt: string | null;
}

// POST /v1/admin/admins: the initial password is given to the new admin out of band.
export interface AdminInput {
  name: string;
  email: string;
  role: AdminRole;
  password: string;
}
