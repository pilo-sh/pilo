// The session's place in the query cache: undefined while unknown, null when signed out.
export const SESSION_QUERY_KEY = ['admin-session'] as const;
export const SETUP_QUERY_KEY = ['admin-setup'] as const;
export const ME_QUERY_KEY = ['admin-me'] as const;
// The query parameter a one-time sign-in link carries its token in (/sign-in?token=…).
export const SIGN_IN_TOKEN_PARAM = 'token';
export const CONSOLE_SIGN_IN_QUERY_KEY = ['admin-console'] as const;
// Added to Pilo Cloud's sign-in address after a sign-out here, so it signs the person out too and
// does not sign them straight back in.
export const SIGNED_OUT_PARAM = 'signedOut';
// The application slug a one-time sign-in link may name (/sign-in?token=…&app=<slug>): opened once
// the token is exchanged, when it is one of the person's applications.
export const SIGN_IN_APP_PARAM = 'app';
