import { hasAbility, useConsoleMode } from '@/mode/mode';
import { useApplication } from '@/session/session';
import { ROLE_ABILITIES } from './roles.constants';
import type { ConsoleAbility } from './roles.types';

// Whether the signed-in person's role in the open application allows an action: one person may
// own one application and only read another (#326). An ability about the instance itself is held
// by nobody in cloud mode, whatever their role (ADR-022 § 8).
export function useCan(ability: ConsoleAbility = 'write'): boolean {
  const mode = useConsoleMode();
  return ROLE_ABILITIES[useApplication().role].includes(ability) && hasAbility(mode, ability);
}
