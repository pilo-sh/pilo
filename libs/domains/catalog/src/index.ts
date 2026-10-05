// Public API of the catalog domain: the module, and the ports apps/api provides with the
// identity and organizations domains.
export {
  CATALOG_ORGANIZATION_DIRECTORY,
  CATALOG_PERSON_RESOLVER,
} from './application/catalog.constants.js';
export type {
  OrganizationDirectory as CatalogOrganizationDirectory,
  OrganizationMembership as CatalogOrganizationMembership,
  PersonResolver as CatalogPersonResolver,
} from './application/catalog.types.js';
export { CatalogModule } from './catalog.module.js';
