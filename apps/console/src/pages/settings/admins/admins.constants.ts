import type { AdminRole } from '@/session/session.types';

export const ADMINS_API = '/v1/admin/admins';
export const ADMINS_QUERY_KEY = ['settings', 'admins'] as const;

// A new admin starts with the least able role.
export const NEW_ADMIN_ROLE: AdminRole = 'read-only';

// The API's rule for an initial password (libs/domains/admins): checked before sending.
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const ADMIN_NAME_MAX_LENGTH = 120;
export const ADMIN_EMAIL_MAX_LENGTH = 254;
