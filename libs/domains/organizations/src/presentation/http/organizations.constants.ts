export const ORGANIZATIONS_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  sessionInvalid: 'SESSION_INVALID',
  accessPending: 'ACCESS_PENDING',
  organizationNotFound: 'ORGANIZATION_NOT_FOUND',
  forbidden: 'FORBIDDEN',
  ownerRequired: 'OWNER_REQUIRED',
  lastOwner: 'LAST_OWNER',
  membershipNotFound: 'MEMBERSHIP_NOT_FOUND',
  roleNotFound: 'ROLE_NOT_FOUND',
  roleProtected: 'ROLE_PROTECTED',
  roleInUse: 'ROLE_IN_USE',
  roleNameTaken: 'ROLE_NAME_TAKEN',
} as const;

export const ORGANIZATION_ID_EXAMPLE = 'org_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const MEMBERSHIP_ID_EXAMPLE = 'mem_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ROLE_ID_EXAMPLE = 'rol_builtin_member';
export const ACCOUNT_ID_EXAMPLE = 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PERMISSION_EXAMPLES = ['projects.create', 'project.view', 'pilo:apps.publish'];
// Loose shape check: the domain validates permissions against the catalog of the role's scope.
export const PERMISSION_PATTERN = /^[a-z][a-z0-9._:-]{0,95}$/;
