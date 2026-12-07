import { ROUTES } from './routes.constants';

// The pages outside any application: an address on one of them, once signed in, goes on to the
// page its `next` names, or to the overview.
export const OUTSIDE_APPLICATION: readonly string[] = [
  ROUTES.signIn,
  ROUTES.signInOperator,
  ROUTES.setup,
];
export const NEXT_PARAM = 'next';
