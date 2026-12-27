import type { OrganizationCommerce } from './organizations.types.js';
import type { RateLimitRule } from '@pilo/rate-limit';

export const ORGANIZATION_REPOSITORY = Symbol('ORGANIZATION_REPOSITORY');
export const MEMBERSHIP_REPOSITORY = Symbol('MEMBERSHIP_REPOSITORY');
export const ROLE_REPOSITORY = Symbol('ROLE_REPOSITORY');
export const ORGANIZATION_LOGO_STORE = Symbol('ORGANIZATION_LOGO_STORE');
export const ORGANIZATION_SETTINGS_REPOSITORY = Symbol('ORGANIZATION_SETTINGS_REPOSITORY');
export const INVITATION_REPOSITORY = Symbol('INVITATION_REPOSITORY');
export const ACCESS_REQUEST_REPOSITORY = Symbol('ACCESS_REQUEST_REPOSITORY');
export const ORGANIZATION_ACTIVITY_REPOSITORY = Symbol('ORGANIZATION_ACTIVITY_REPOSITORY');
export const TOKEN_GENERATOR = Symbol('TOKEN_GENERATOR');

// Ports implemented by apps/api with the identity domain (docs/ARCHITECTURE.md → Dependency rules).
export const PERSON_RESOLVER = Symbol('PERSON_RESOLVER');
export const ACCOUNT_DIRECTORY = Symbol('ACCOUNT_DIRECTORY');
export const ACCESS_GRANTER = Symbol('ACCESS_GRANTER');
export const ORGANIZATION_NOTIFIER = Symbol('ORGANIZATION_NOTIFIER');
export const ORGANIZATION_COMMERCE_DIRECTORY = Symbol('ORGANIZATION_COMMERCE_DIRECTORY');
export const PROJECT_ROLE_MEMBERS = Symbol('PROJECT_ROLE_MEMBERS');

// The commercial state of an organization in the admin list (#189), from billing and catalog.
export const COMMERCE_STATUSES = ['SUBSCRIBED', 'AT_RISK', 'FREE'] as const;
// An owner of a TEAM organization, or an account whose organization has a running paid subscription,
// cannot be deleted (#216).
export const ACCOUNT_RELEASE_BLOCKERS = ['OWNS_ORGANIZATIONS', 'HAS_ACTIVE_SUBSCRIPTIONS'] as const;

// The admin's list of organizations.
export const ORGANIZATION_LIST_LIMITS = { default: 50, max: 100 } as const;
// How the admin sorts the organizations (#532): newest first, or by money in one currency.
export const ORGANIZATION_LIST_SORTS = ['created', 'mrr', 'revenue'] as const;
// The CSV export refuses beyond this many rows (#532), as the sales exports do.
export const ORGANIZATION_EXPORT_MAX_ROWS = 10_000;
// A sort by money reads this many of the highest amounts, then applies the other filters.
export const ORGANIZATION_RANK_DEPTH = 1_000;
export const ACTIVITY_LIST_LIMITS = { default: 50, max: 100 } as const;
export const MEMBER_LIST_LIMITS = { default: 50, max: 100 } as const;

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

// An organization billing and catalog know nothing of.
export const FREE_WITHOUT_PRODUCT: OrganizationCommerce = {
  status: 'FREE',
  primaryProduct: null,
  mrr: [],
};
