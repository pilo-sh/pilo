// Every request changing something, made with the session, carries its CSRF token (ADR-015 § 4).
export const CSRF_HEADER = 'x-csrf-token';
// The application an admin request acts for, by id (libs/domains/admins, ADMIN_APPLICATION_HEADER).
// Without it the API acts for the default application.
export const APPLICATION_HEADER = 'x-pilo-application';
export const SAFE_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS'];

// The console's own session routes (libs/domains/admins, admin-session.controller.ts).
export const SESSION_API = '/v1/admin/session';
export const SETUP_API = '/v1/admin/setup';
export const PASSWORD_API = '/v1/admin/session/password';
// A one-time sign-in token exchanged for a session (#325): same answer and cookie as SESSION_API.
export const SESSION_EXCHANGE_API = '/v1/admin/session/exchange';
// How this console signs its admins in: a sign-in page elsewhere (Pilo Cloud) or its own.
export const CONSOLE_API = '/v1/admin/console';
// The signed-in person and the applications they administer, with their role in each.
export const ME_API = '/v1/admin/me';

// Platform's health routes, unversioned and public (apps/api, UNVERSIONED_ROUTES).
export const HEALTH_API = { live: '/health/live', ready: '/health/ready' } as const;

// How long a read stays fresh before the console asks again, and how often it retries.
export const QUERY_STALE_MS = 15_000;
export const QUERY_RETRIES = 1;

// A downloaded file's name when the response does not give one.
export const DOWNLOAD_FALLBACK_NAME = 'export.csv';
// The file name in a Content-Disposition header: filename="sales.csv".
export const CONTENT_DISPOSITION_NAME = /filename="?([^";]+)"?/i;
// How long a downloaded file's object URL is kept before it is freed.
export const DOWNLOAD_REVOKE_DELAY_MS = 60_000;
