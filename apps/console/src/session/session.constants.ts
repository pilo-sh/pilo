// The session's place in the query cache: undefined while unknown, null when signed out.
export const SESSION_QUERY_KEY = ['admin-session'] as const;
export const SETUP_QUERY_KEY = ['admin-setup'] as const;
export const ME_QUERY_KEY = ['admin-me'] as const;
export const CONSOLE_SETTINGS_QUERY_KEY = ['admin-console'] as const;
// The developer's account on the platform, in cloud mode: null without a session there.
export const PLATFORM_ACCOUNT_QUERY_KEY = ['platform-account'] as const;
// The reads that outlive a change of person: the session's own, and what does not depend on who
// is signed in to the instance.
export const KEPT_QUERY_KEYS: readonly string[] = [
  SESSION_QUERY_KEY[0],
  CONSOLE_SETTINGS_QUERY_KEY[0],
  PLATFORM_ACCOUNT_QUERY_KEY[0],
];
