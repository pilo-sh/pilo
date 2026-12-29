import type { StatusTone } from '@/components/patterns/patterns.types';
import type { ApiKeyExpiry, ApiKeyForm, ApiKeyScopeGroup, ApiKeyState } from './api-keys.types';

// libs/domains/api-keys, api-keys-admin.controller.ts.
export const API_KEYS_API = '/v1/admin/api-keys';
export const API_KEYS_KEY = ['api-keys'] as const;

// The runtime scopes a new key may hold, by area and in the design's order (apps/api,
// RUNTIME_AREAS). Data scopes (ADR-014) are not offered here yet.
export const API_KEY_SCOPE_GROUPS: readonly ApiKeyScopeGroup[] = [
  { id: 'signIn', scopes: ['auth.flows'] },
  { id: 'users', scopes: ['users.act', 'organizations.read', 'forms.submit'] },
  { id: 'projects', scopes: ['projects.read', 'projects.write'] },
  { id: 'billing', scopes: ['catalog.read', 'billing.read', 'billing.manage'] },
  { id: 'usage', scopes: ['usage.read', 'usage.write'] },
  { id: 'emails', scopes: ['emails.send'] },
];

export const API_KEY_EXPIRIES: readonly ApiKeyExpiry[] = ['never', '30', '90', '365', 'date'];

export const API_KEY_NAME_MAX_LENGTH = 100;

// A row shows this many scopes, then how many more.
export const API_KEY_SCOPES_SHOWN = 3;

export const API_KEY_STATE_TONES: Readonly<Record<ApiKeyState, StatusTone>> = {
  active: 'success',
  expired: 'warning',
  revoked: 'neutral',
};

export const EMPTY_API_KEY_FORM: ApiKeyForm = { name: '', scopes: [], expiry: 'never', date: '' };

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
