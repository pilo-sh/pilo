import { ApiKeyScopeNotGrantableError, ApiKeyScopeUnknownError } from '../domain/errors.js';
import type { DataScopeDirectory, ScopeDelegation } from './api-keys.types.js';

// A key may only hold scopes the admin credential is allowed to delegate (requested ⊆ grantable,
// ADR-013 § 4), whoever calls, at creation as at any change. Authorization comes first, from the
// request alone: a refused credential learns nothing of the instance's collections, and none is
// looked up for it. A data scope then needs a usable collection of this instance (ADR-014 § 5).
export async function assertDelegable(
  dataScopes: DataScopeDirectory,
  { scopes, grantableScopes, everyDataScope }: ScopeDelegation,
): Promise<void> {
  const notGrantable = scopes.filter(
    (scope) =>
      !grantableScopes.includes(scope) &&
      !(everyDataScope === true && dataScopes.isDataScope(scope)),
  );
  if (notGrantable.length > 0) {
    throw new ApiKeyScopeNotGrantableError([...new Set(notGrantable)]);
  }
  const unusable = await dataScopes.unusable(
    scopes.filter((scope) => dataScopes.isDataScope(scope)),
  );
  if (unusable.length > 0) {
    throw new ApiKeyScopeUnknownError([...new Set(unusable)]);
  }
}
