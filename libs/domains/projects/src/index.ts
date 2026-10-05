// Public API of the projects domain: the module, and the ports apps/api provides with the
// identity and organizations domains.
export {
  ORGANIZATION_DIRECTORY,
  PROJECT_ACCOUNT_DIRECTORY,
  PROJECT_PERSON_RESOLVER,
} from './application/projects.constants.js';
export type {
  AccountDirectory as ProjectAccountDirectory,
  OrganizationDirectory,
  OrganizationMembership,
  PersonResolver as ProjectPersonResolver,
} from './application/projects.types.js';
export type { RoleGrant } from './domain/projects.types.js';
export { ProjectsModule } from './projects.module.js';
