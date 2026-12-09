import type { ConsoleMode } from '@/mode/mode.types';
import { ROUTES } from './routes.constants';

// The pages outside any application, in each mode: an address on one of them, once signed in,
// goes on to the page its `next` names, or to the overview. Self-hosted, the sign-in and the first
// run; in cloud mode, the developer's sign-in and sign-up.
export const OUTSIDE_APPLICATION: Readonly<Record<ConsoleMode['kind'], readonly string[]>> = {
  'self-hosted': [ROUTES.signIn, ROUTES.setup],
  cloud: [ROUTES.signIn, ROUTES.signUp, ROUTES.signUpVerify],
};
export const NEXT_PARAM = 'next';
