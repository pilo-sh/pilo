export { applications } from './applications.schema.js';
export { runInApplication, scopedApplicationId } from './application-scope.js';
export { forEachApplication, withoutApplication } from './applications.js';
export {
  DATABASE,
  DATABASE_POOL,
  DEFAULT_APPLICATION_ID,
  DEFAULT_APPLICATION_SLUG,
  MIGRATIONS_FOLDER,
  TENANT_SETTINGS,
} from './database.constants.js';
export { DatabaseModule } from './database.module.js';
export { InstanceIdentityMismatchError, InstanceModeMismatchError } from './database.errors.js';
export {
  createDatabaseConnection,
  foreignKeyViolationConstraint,
  isDatabaseReachable,
  setTenantContext,
  uniqueViolationConstraint,
  withTenantContext,
} from './database.js';
export type {
  ApplicationFailure,
  Database,
  DatabaseConnection,
  DatabaseExecutor,
  DatabaseTransaction,
  TenantContext,
} from './database.types.js';
export { runMigrations } from './migrations.js';
export {
  recordInstanceIdentity,
  verifyInstanceIdentity,
  verifyInstanceIdentityBeforeMigration,
} from './instance-identity.js';
export {
  assertInstanceMode,
  readInstanceMode,
  recordInstanceMode,
  verifyInstanceMode,
} from './instance-mode.js';
