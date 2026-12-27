import type { RouteName } from '@/app/routes.types';
import type { ConsoleAbility } from '@/lib/roles.types';
import type { SelfHostedMode } from './mode.types';

// The mode's place in the query cache: it outlives every change of person.
export const CONSOLE_MODE_QUERY_KEY = ['console-mode'] as const;

export const SELF_HOSTED: SelfHostedMode = { kind: 'self-hosted' };

// What is about the instance as a whole, not about one application (ADR-022 § 8). It exists in
// self-hosted mode only: in cloud mode these pages are no route, no menu names them, and nobody
// holds these abilities. The API refuses the same there, whatever the console shows.

// The first run, managing admins from the console, one's own password, and the sales emails one
// gets (an admin the operator manages has no verified email to send them to, #544).
export const INSTANCE_LEVEL_ROUTES: readonly RouteName[] = [
  'setup',
  'adminNew',
  'admin',
  'accountPassword',
  'accountNotifications',
];

// Who administers an application is decided on the operator's platform, never here.
export const INSTANCE_LEVEL_ABILITIES: readonly ConsoleAbility[] = ['manageAdmins'];
