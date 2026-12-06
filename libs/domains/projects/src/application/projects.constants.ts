import type { RateLimitRule } from '@pilo/rate-limit';

export const PROJECT_REPOSITORY = Symbol('PROJECT_REPOSITORY');
export const PROJECT_MEMBER_REPOSITORY = Symbol('PROJECT_MEMBER_REPOSITORY');
export const PROJECT_PIN_REPOSITORY = Symbol('PROJECT_PIN_REPOSITORY');
export const PROJECT_SETTINGS_REPOSITORY = Symbol('PROJECT_SETTINGS_REPOSITORY');
export const PROJECT_INVITATION_REPOSITORY = Symbol('PROJECT_INVITATION_REPOSITORY');
export const PROJECT_ACCESS_REQUEST_REPOSITORY = Symbol('PROJECT_ACCESS_REQUEST_REPOSITORY');
export const PROJECT_TOKEN_GENERATOR = Symbol('PROJECT_TOKEN_GENERATOR');

// Ports implemented by apps/api with the identity and organizations domains.
export const PROJECT_PERSON_RESOLVER = Symbol('PROJECT_PERSON_RESOLVER');
export const PROJECT_ACCOUNT_DIRECTORY = Symbol('PROJECT_ACCOUNT_DIRECTORY');
export const ORGANIZATION_DIRECTORY = Symbol('ORGANIZATION_DIRECTORY');
export const PROJECT_ACCESS_GRANTER = Symbol('PROJECT_ACCESS_GRANTER');
export const PROJECT_NOTIFIER = Symbol('PROJECT_NOTIFIER');

const ONE_HOUR_IN_SECONDS = 3600;

// Initial values, to be tuned with real traffic.
export const PROJECTS_RATE_LIMITS = {
  invitationsPerProject: {
    name: 'projects.invite.project',
    limit: 100,
    windowSeconds: ONE_HOUR_IN_SECONDS,
  },
  accessRequestsPerAccount: {
    name: 'projects.access-request.account',
    limit: 10,
    windowSeconds: ONE_HOUR_IN_SECONDS,
  },
} satisfies Record<string, RateLimitRule>;

export const PROJECT_LIST_LIMITS = { default: 50, max: 100 } as const;
