// Public API of the organizations domain: the module, and the ports apps/api provides with the
// identity domain.
export { ACCOUNT_DIRECTORY, PERSON_RESOLVER } from './application/organizations.constants.js';
export type {
  AccountDirectory,
  AccountProfile,
  PersonResolver,
} from './application/organizations.types.js';
export type { Person } from './domain/organizations.types.js';
export { OrganizationsModule } from './organizations.module.js';
