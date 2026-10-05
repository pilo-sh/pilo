export const PROJECTS_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  sessionInvalid: 'SESSION_INVALID',
  accessPending: 'ACCESS_PENDING',
  organizationNotFound: 'ORGANIZATION_NOT_FOUND',
  projectNotFound: 'PROJECT_NOT_FOUND',
  forbidden: 'FORBIDDEN',
  projectMemberNotFound: 'PROJECT_MEMBER_NOT_FOUND',
  alreadyProjectMember: 'ALREADY_PROJECT_MEMBER',
  notOrganizationMember: 'NOT_ORGANIZATION_MEMBER',
  roleNotFound: 'ROLE_NOT_FOUND',
} as const;

export const PROJECT_ID_EXAMPLE = 'prj_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PROJECT_MEMBER_ID_EXAMPLE = 'pmb_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ORGANIZATION_ID_EXAMPLE = 'org_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ACCOUNT_ID_EXAMPLE = 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PROJECT_ROLE_ID_EXAMPLE = 'rol_builtin_viewer';
export const ORGANIZATION_ID_PREFIX = 'org';
