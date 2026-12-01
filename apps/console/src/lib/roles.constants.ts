import type { AdminRole } from '@/session/session.types';
import type { ConsoleAbility } from './roles.types';

// The roles, from the most to the least able (libs/domains/admins, ADMIN_ROLES). A read-only
// admin sees every screen without its actions; managing admins is the owners'. The API refuses
// anyway: this only spares a button that would answer 403.
export const ADMIN_ROLES: readonly AdminRole[] = ['owner', 'admin', 'read-only'];

export const ROLE_ABILITIES: Readonly<Record<AdminRole, readonly ConsoleAbility[]>> = {
  owner: ['write', 'manageAdmins'],
  admin: ['write'],
  'read-only': [],
};
