import type { ConsoleMode } from '@/mode/mode.types';
import { ROUTES } from './routes.constants';
import type { RouteName } from './routes.types';

// The pages outside any application, in each mode: an address on one of them, once signed in,
// goes on to the page its `next` names, or to the overview. Self-hosted, the sign-in and the first
// run; in cloud mode, the developer's sign-in and sign-up.
export const OUTSIDE_APPLICATION: Readonly<Record<ConsoleMode['kind'], readonly string[]>> = {
  'self-hosted': [ROUTES.signIn, ROUTES.setup],
  cloud: [
    ROUTES.signIn,
    ROUTES.signUp,
    ROUTES.signUpVerify,
    ROUTES.passwordForgot,
    ROUTES.passwordReset,
    ROUTES.oauthCallback,
    ROUTES.twoFactorSignIn,
    ROUTES.invitation,
  ],
};
export const NEXT_PARAM = 'next';

// The pages outside any application, whatever the mode: none of them is a page to return to after
// signing in (#397).
export const ENTRY_ROUTES: readonly RouteName[] = [
  'signIn',
  'signUp',
  'signUpVerify',
  'passwordForgot',
  'passwordReset',
  'oauthCallback',
  'twoFactorSignIn',
  'invitation',
  'newApplication',
  'setup',
];

// What a `next` is read against: it is kept only when it stays on this origin.
export const NEXT_ORIGIN = 'http://console.invalid';

// A backslash (browsers read it as a slash) or a control character (browsers drop tabs and line
// breaks): never part of a page's address, and a way to write another host.
// oxlint-disable-next-line no-control-regex
export const NEXT_FORBIDDEN = /[\\\u0000-\u001f\u007f]/;

// The application last opened in this browser, per signed-in person (#460): the root opens it
// while they still have access to it. The key is followed by the person's id.
export const LAST_APPLICATION_STORAGE_KEY = 'console_last_application';
