import { useApplication } from '@/session/session';
import { ROLE_ABILITIES } from './roles.constants';
import type { ConsoleAbility } from './roles.types';

// Whether the signed-in person's role in the open application allows an action: one person may
// own one application and only read another (#326).
export function useCan(ability: ConsoleAbility = 'write'): boolean {
  return ROLE_ABILITIES[useApplication().role].includes(ability);
}
