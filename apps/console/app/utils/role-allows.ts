import { ROLE_DENIED_ACTIONS } from '~/console.constants';
import type { AdminRole } from '~/console.types';

// Whether a role may use one of the console's pages or actions; an unknown role (not signed in
// yet) is not refused here: the API and the session middleware decide.
export function roleAllows(role: AdminRole | undefined, action: string): boolean {
  return role === undefined || !ROLE_DENIED_ACTIONS[role].includes(action);
}
