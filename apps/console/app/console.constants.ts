// The console's pages, by the action names Trame blocks ask their host to resolve.
export const CONSOLE_ROUTES: Readonly<Record<string, string>> = {
  overview: '/',
};

// Platform's health routes, unversioned and public (apps/api, UNVERSIONED_ROUTES).
export const HEALTH_ROUTES = {
  live: '/health/live',
  ready: '/health/ready',
} as const;

export const CONSOLE_LOCALES = ['en', 'fr'] as const;
