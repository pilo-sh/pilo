// Public API of the organizations domain: the module, and the ports apps/api provides with the
// identity and notifications domains.
export {
  ACCESS_GRANTER,
  ACCOUNT_DIRECTORY,
  ORGANIZATION_NOTIFIER,
  PERSON_RESOLVER,
} from './application/organizations.constants.js';
export type {
  AccessGranter,
  AccessRequestDecisionEmail,
  AccessRequestEmail,
  AccountDirectory,
  AccountProfile,
  InvitationEmail,
  OrganizationNotifier,
  PersonResolver,
} from './application/organizations.types.js';
export type { Person } from './domain/organizations.types.js';
export { OrganizationsModule } from './organizations.module.js';
