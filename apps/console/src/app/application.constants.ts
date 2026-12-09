import { ROUTES } from './routes.constants';

// The pages outside any application: an address on one of them, once signed in, goes on to the
// page its `next` names, or to the overview.
export const OUTSIDE_APPLICATION: readonly string[] = [
  ROUTES.signIn,
  ROUTES.signInOperator,
  ROUTES.setup,
];
// The same in cloud mode, with the developer's sign-up pages.
export const CLOUD_OUTSIDE_APPLICATION: readonly string[] = [
  ...OUTSIDE_APPLICATION,
  ROUTES.signUp,
  ROUTES.signUpVerify,
];
export const NEXT_PARAM = 'next';
