export const ORGANIZATION_REPOSITORY = Symbol('ORGANIZATION_REPOSITORY');
export const MEMBERSHIP_REPOSITORY = Symbol('MEMBERSHIP_REPOSITORY');
export const ROLE_REPOSITORY = Symbol('ROLE_REPOSITORY');
export const ORGANIZATION_SETTINGS_REPOSITORY = Symbol('ORGANIZATION_SETTINGS_REPOSITORY');

// Ports implemented by apps/api with the identity domain (docs/ARCHITECTURE.md → Dependency rules).
export const PERSON_RESOLVER = Symbol('PERSON_RESOLVER');
export const ACCOUNT_DIRECTORY = Symbol('ACCOUNT_DIRECTORY');
