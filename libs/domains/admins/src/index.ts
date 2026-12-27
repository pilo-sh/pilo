// Public API of the admins domain (ADR-015 § 4): the module, the use case apps/api uses to
// authenticate console sessions and the one it runs at start, and what the guard needs to read a
// session and its role's scopes, and the port apps/api provides with the organizations domain.
export { AdminsModule } from './admins.module.js';
export { PostgresAdminContacts } from './infrastructure/postgres-admin-contacts.js';
export type { AdminContact } from './infrastructure/admins.types.js';
export { AuthenticateAdminKey } from './application/authenticate-admin-key.js';
export { AuthenticateAdminSession } from './application/authenticate-admin-session.js';
export { adminKeyScopesFor } from './presentation/http/admin-key-scopes.js';
export { ADMIN_KEY_SECRET_PREFIX } from './domain/admins.constants.js';
export { IssueSetupToken } from './application/issue-setup-token.js';
export { ListOwnApplications } from './application/list-own-applications.js';
export type {
  AdminApplication,
  AuthenticatedAdmin,
  AuthenticatedAdminKey,
} from './application/admins.types.js';
export type { AdminRole } from './domain/admins.types.js';
export {
  ADMIN_APPLICATION_HEADER,
  ADMIN_CSRF_HEADER,
  ADMIN_ROLE_SCOPES,
  ADMIN_SESSION_COOKIE,
} from './presentation/http/admins.constants.js';
export { adminSessionTokenOf } from './presentation/http/session-cookie.js';
export {
  APPLICATION_DATA_PURGER,
  APPLICATION_ROLE_SEEDER,
} from './infrastructure/admins.constants.js';
export type {
  ApplicationDataPurger,
  ApplicationRoleSeeder,
  PurgedApplicationData,
} from './infrastructure/admins.types.js';
