import { useAdmin } from '@/session/session';
import { ROLE_ABILITIES } from './roles.constants';
import type { ConsoleAbility } from './roles.types';

// Whether the signed-in admin's role allows an action.
export function useCan(ability: ConsoleAbility = 'write'): boolean {
  return ROLE_ABILITIES[useAdmin().role].includes(ability);
}
