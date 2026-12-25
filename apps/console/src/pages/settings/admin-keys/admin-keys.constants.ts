import type { StatusTone } from '@/components/patterns/patterns.types';
import type { AdminKeyStatus, AdminScopeArea } from './admin-keys.types';

// libs/domains/admins, admin-keys controller (ADR-024); docs/API.md « Admin API keys ».
export const ADMIN_KEYS_API = '/v1/admin/admin-keys';
export const ADMIN_KEYS_KEY = ['admin-keys'] as const;

// The admin scopes a key may hold, by area (docs/API.md, admin scopes). Never offered, as a key
// may never hold them: managing admins and admin keys, creating or revoking API keys, delegation.
export const ADMIN_KEY_SCOPE_AREAS: readonly AdminScopeArea[] = [
  { id: 'catalog', read: 'admin.catalog.read', write: 'admin.catalog.write' },
  { id: 'billing', read: 'admin.billing.read', write: 'admin.billing.configure' },
  { id: 'subscriptions', read: 'admin.subscriptions.read', write: 'admin.subscriptions.manage' },
  { id: 'identity', read: 'admin.identity.read', write: 'admin.identity.write' },
  { id: 'organizations', read: 'admin.organizations.read', write: 'admin.organizations.write' },
  { id: 'usage', read: 'admin.usage.read', write: 'admin.usage.manage' },
  { id: 'content', read: 'admin.content.read', write: 'admin.content.write' },
  { id: 'email', read: 'admin.email.read', write: 'admin.email.write' },
  { id: 'webhooks', read: 'admin.webhooks.read', write: 'admin.webhooks.manage' },
  { id: 'data', read: 'admin.data.read', write: 'admin.data.write' },
  { id: 'apiKeys', read: 'admin.api-keys.read' },
  { id: 'audit', read: 'admin.audit.read' },
];

export const ADMIN_KEY_NAME_MAX_LENGTH = 100;

export const ADMIN_KEY_STATUS_TONES: Readonly<Record<AdminKeyStatus, StatusTone>> = {
  active: 'success',
  expired: 'warning',
  revoked: 'neutral',
  creator_removed: 'danger',
};
