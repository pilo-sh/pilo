import { Lock, PanelsTopLeft, Settings, Shield } from '@lucide/vue';
import type { AdminRole, NavSectionDefinition, ThemePreference } from './console.types';

// The console's pages, by the action names Trame blocks ask their host to resolve. A `:name`
// segment is filled from the record the link is for.
export const CONSOLE_ROUTES: Readonly<Record<string, string>> = {
  overview: '/',
  signIn: '/sign-in',
  setup: '/setup',
  admins: '/admins',
  adminNew: '/admins/new',
  admin: '/admins/:id',
  accountPassword: '/account/password',
};

// The pages shown without a session: the sign-in and the first run.
export const PUBLIC_PAGES: readonly string[] = [CONSOLE_ROUTES.signIn!, CONSOLE_ROUTES.setup!];

// The API's routes are on the origin's root: Nuxt's $fetch would otherwise prefix them with the
// console's base URL (/console/), where the API answers its pages instead.
export const API_BASE_URL = '/';

// Platform's health routes, unversioned and public (apps/api, UNVERSIONED_ROUTES).
export const HEALTH_ROUTES = {
  live: '/health/live',
  ready: '/health/ready',
} as const;

// The console's own API routes (libs/domains/admins, admin-session.controller.ts).
export const ADMIN_API = {
  session: '/v1/admin/session',
  setup: '/v1/admin/setup',
  admins: '/v1/admin/admins',
  password: '/v1/admin/session/password',
} as const;

// Every request changing something, made with the session, carries its CSRF token (ADR-015 § 4).
export const CSRF_HEADER = 'x-csrf-token';
export const SAFE_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS'];

// The mutations the console's blocks run through their host (plugins/block-host.ts).
export const CONSOLE_ACTIONS = {
  signIn: 'admin.signIn',
  setup: 'admin.setup',
  signOut: 'admin.signOut',
} as const;

// Managing admins is the owners' (`admin.admins.manage`): its pages.
const MANAGE_ADMINS: readonly string[] = ['adminNew', 'admin'];

// The pages and actions a role may not use: the host hides them (a read-only admin sees the
// screens without their actions) and the console does not open them. The API refuses them anyway.
export const ROLE_DENIED_ACTIONS: Readonly<Record<AdminRole, readonly string[]>> = {
  owner: [],
  admin: MANAGE_ADMINS,
  'read-only': MANAGE_ADMINS,
};

// The roles, from the most to the least able (libs/domains/admins, ADMIN_ROLES).
export const ADMIN_ROLES: readonly AdminRole[] = ['owner', 'admin', 'read-only'];

// The API's error codes the console words itself; any other answers with the generic failure.
export const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  ADMIN_CREDENTIALS_INVALID: 'errors.credentials',
  ADMIN_SETUP_TOKEN_INVALID: 'errors.setupToken',
  ADMIN_SETUP_CLOSED: 'errors.setupClosed',
  ADMIN_EMAIL_TAKEN: 'errors.emailTaken',
  ADMIN_NOT_FOUND: 'errors.adminNotFound',
  ADMIN_LAST_OWNER: 'errors.lastOwner',
  ADMIN_PASSWORD_INVALID: 'errors.passwordInvalid',
  INSUFFICIENT_SCOPE: 'errors.insufficientScope',
  RATE_LIMITED: 'errors.rateLimited',
  INVALID_REQUEST: 'errors.invalid',
};

export const CONSOLE_LOCALES = ['en', 'fr'] as const;

// The rail's sections, in order. A section's submenu lists its groups; a page the admin's role may
// not open is left out, and a group or section left empty disappears. Each later screen adds its
// section or its item here.
export const CONSOLE_NAV: readonly NavSectionDefinition[] = [
  { id: 'overview', icon: PanelsTopLeft, route: 'overview', groups: [] },
  {
    id: 'settings',
    icon: Settings,
    route: 'admins',
    groups: [
      { id: 'access', items: [{ id: 'admins', route: 'admins', icon: Shield }] },
      { id: 'account', items: [{ id: 'password', route: 'accountPassword', icon: Lock }] },
    ],
  },
];

// Per-viewer conveniences, kept in the browser: the colour scheme, and whether the submenu is
// collapsed (per admin). Losing them only brings the defaults back.
export const THEME_STORAGE_KEY = 'console_theme';
export const NAV_COLLAPSED_STORAGE_KEY = 'console_nav_collapsed';
export const THEME_PREFERENCES: readonly ThemePreference[] = ['light', 'system', 'dark'];

// Below this width, the rail and the submenu move into a sheet opened from the top bar.
export const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';
