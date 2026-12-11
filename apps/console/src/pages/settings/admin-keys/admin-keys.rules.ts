import { ADMIN_KEY_SCOPE_AREAS } from './admin-keys.constants';
import type { AdminKey, AdminKeyForm, AdminScopeLevel } from './admin-keys.types';

// A new key reads every area, as the API gives a key created without scopes: the admin widens
// or narrows it.
export function emptyAdminKeyForm(): AdminKeyForm {
  return {
    name: '',
    levels: Object.fromEntries(ADMIN_KEY_SCOPE_AREAS.map((area) => [area.id, 'read'])) as Record<
      string,
      AdminScopeLevel
    >,
    expiry: 'never',
    date: '',
  };
}

// The scopes the chosen levels give: write includes read.
export function scopesOf(levels: Record<string, AdminScopeLevel>): string[] {
  return ADMIN_KEY_SCOPE_AREAS.flatMap((area) => {
    const level = levels[area.id] ?? 'none';
    if (level === 'none') return [];
    return level === 'write' && area.write ? [area.read, area.write] : [area.read];
  });
}

// The scopes a key holds but may not use now: its creator's role no longer allows them.
export function unusableScopes(key: AdminKey): string[] {
  return key.scopes.filter((scope) => !key.usableScopes.includes(scope));
}
