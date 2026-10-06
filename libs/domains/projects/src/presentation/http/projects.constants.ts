export const PROJECTS_ERROR_CODES = {
  invalidRequest: 'INVALID_REQUEST',
  sessionInvalid: 'SESSION_INVALID',
  accessPending: 'ACCESS_PENDING',
  organizationNotFound: 'ORGANIZATION_NOT_FOUND',
  projectNotFound: 'PROJECT_NOT_FOUND',
  conversionRequired: 'ORGANIZATION_CONVERSION_REQUIRED',
  forbidden: 'FORBIDDEN',
  projectMemberNotFound: 'PROJECT_MEMBER_NOT_FOUND',
  alreadyProjectMember: 'ALREADY_PROJECT_MEMBER',
  notOrganizationMember: 'NOT_ORGANIZATION_MEMBER',
  roleNotFound: 'ROLE_NOT_FOUND',
  alreadyHasAccess: 'ALREADY_HAS_ACCESS',
  invitationNotFound: 'INVITATION_NOT_FOUND',
  invitationNotPending: 'INVITATION_NOT_PENDING',
  invitationEmailMismatch: 'INVITATION_EMAIL_MISMATCH',
  invitationsNotConfigured: 'INVITATIONS_NOT_CONFIGURED',
  accessRequestNotFound: 'ACCESS_REQUEST_NOT_FOUND',
  accessRequestNotPending: 'ACCESS_REQUEST_NOT_PENDING',
  accessRequestsNotConfigured: 'ACCESS_REQUESTS_NOT_CONFIGURED',
} as const;

export const PROJECT_ID_EXAMPLE = 'prj_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PROJECT_MEMBER_ID_EXAMPLE = 'pmb_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ORGANIZATION_ID_EXAMPLE = 'org_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const ACCOUNT_ID_EXAMPLE = 'usr_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PROJECT_ROLE_ID_EXAMPLE = 'rol_builtin_viewer';
export const ORGANIZATION_ID_PREFIX = 'org';
export const PROJECT_INVITATION_ID_EXAMPLE = 'pinv_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const PROJECT_ACCESS_REQUEST_ID_EXAMPLE = 'pacr_01jbz3k6w0q8m2v4t6y8a0c2e4';
export const INVITATION_TOKEN_EXAMPLE = 'n3Jv0d7oQ2xk9Yt1Rr4c8Wm6Zs5Lp0Aa2Bb3Cc4Dd5E';
export const INVITATION_TOKEN_MAX_LENGTH = 200;
export const INVITATION_URL_TEMPLATE_EXAMPLE =
  'https://app.example.com/project-invitations?token={token}';
export const ACCESS_REQUEST_URL_TEMPLATE_EXAMPLE =
  'https://app.example.com/projects/{projectId}/access-requests/{requestId}';
