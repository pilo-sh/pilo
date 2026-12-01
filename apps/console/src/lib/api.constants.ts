// Every request changing something, made with the session, carries its CSRF token (ADR-015 § 4).
export const CSRF_HEADER = 'x-csrf-token';
export const SAFE_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS'];

// The console's own session routes (libs/domains/admins, admin-session.controller.ts).
export const SESSION_API = '/v1/admin/session';
export const SETUP_API = '/v1/admin/setup';
export const PASSWORD_API = '/v1/admin/session/password';

// Platform's health routes, unversioned and public (apps/api, UNVERSIONED_ROUTES).
export const HEALTH_API = { live: '/health/live', ready: '/health/ready' } as const;

// How long a read stays fresh before the console asks again, and how often it retries.
export const QUERY_STALE_MS = 15_000;
export const QUERY_RETRIES = 1;
