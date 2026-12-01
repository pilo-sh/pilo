import type { RateLimitRule } from '@pilo-platform/rate-limit';

export const ORGANIZATION_REPOSITORY = Symbol('ORGANIZATION_REPOSITORY');
export const MEMBERSHIP_REPOSITORY = Symbol('MEMBERSHIP_REPOSITORY');
export const ROLE_REPOSITORY = Symbol('ROLE_REPOSITORY');
export const ORGANIZATION_SETTINGS_REPOSITORY = Symbol('ORGANIZATION_SETTINGS_REPOSITORY');
export const INVITATION_REPOSITORY = Symbol('INVITATION_REPOSITORY');
export const ACCESS_REQUEST_REPOSITORY = Symbol('ACCESS_REQUEST_REPOSITORY');
export const TOKEN_GENERATOR = Symbol('TOKEN_GENERATOR');

// Ports implemented by apps/api with the identity domain (docs/ARCHITECTURE.md → Dependency rules).
export const PERSON_RESOLVER = Symbol('PERSON_RESOLVER');
export const ACCOUNT_DIRECTORY = Symbol('ACCOUNT_DIRECTORY');
export const ACCESS_GRANTER = Symbol('ACCESS_GRANTER');
export const ORGANIZATION_NOTIFIER = Symbol('ORGANIZATION_NOTIFIER');

// The admin's list of organizations.
export const ORGANIZATION_LIST_LIMITS = { default: 50, max: 100 } as const;

const ONE_HOUR_IN_SECONDS = 3600;

// Initial values, to be tuned with real traffic.
export const ORGANIZATIONS_RATE_LIMITS = {
  invitationsPerOrganization: {
    name: 'organizations.invite.organization',
    limit: 100,
    windowSeconds: ONE_HOUR_IN_SECONDS,
  },
  accessRequestsPerAccount: {
    name: 'organizations.access-request.account',
    limit: 10,
    windowSeconds: ONE_HOUR_IN_SECONDS,
  },
} satisfies Record<string, RateLimitRule>;
