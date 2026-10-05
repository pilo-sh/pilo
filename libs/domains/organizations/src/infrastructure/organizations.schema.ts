import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  pgPolicy,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { ROLE_SCOPES } from '../domain/organizations.constants.js';
import {
  ORGANIZATION_SETTINGS_ROW_ID,
  ORGANIZATIONS_CONSTRAINTS,
  ORGANIZATIONS_POLICIES,
  TENANT_SETTING_NAMES,
} from './organizations.constants.js';

// Private to the organizations domain.

const currentOrganization = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.organizationId}', true)`,
);
const currentAccount = sql.raw(`current_setting('${TENANT_SETTING_NAMES.accountId}', true)`);

// Tenant-owned: visible within the organization's context, or to its members. Row level
// security is forced in the migration so that it also applies to the table owner.
export const organizations = pgTable(
  'organizations',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: text('deleted_by'),
  },
  (table) => [
    pgPolicy(ORGANIZATIONS_POLICIES.organizations, {
      for: 'all',
      using: sql`${table.id} = ${currentOrganization} or ${table.id} in (select organization_id from organization_memberships where account_id = ${currentAccount})`,
    }),
  ],
);

// The instance's roles: built-in ones (with a key, seeded by the migration) and custom ones.
export const roles = pgTable(
  'roles',
  {
    id: text('id').primaryKey(),
    key: text('key'),
    name: text('name').notNull(),
    scope: text('scope').notNull(),
    permissions: text('permissions').array().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(ORGANIZATIONS_CONSTRAINTS.uniqueRoleKey).on(table.key),
    unique(ORGANIZATIONS_CONSTRAINTS.uniqueRoleName).on(table.scope, table.name),
    check(
      ORGANIZATIONS_CONSTRAINTS.roleScopeCheck,
      sql`${table.scope} in (${sql.raw(ROLE_SCOPES.map((scope) => `'${scope}'`).join(', '))})`,
    ),
  ],
);

// Tenant-owned: visible within the organization's context, or to the account itself.
export const organizationMemberships = pgTable(
  'organization_memberships',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').notNull(),
    // Identity account id; no foreign key across domains.
    accountId: text('account_id').notNull(),
    roleId: text('role_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(ORGANIZATIONS_CONSTRAINTS.uniqueMembership).on(table.organizationId, table.accountId),
    index(ORGANIZATIONS_CONSTRAINTS.membershipAccountIndex).on(table.accountId),
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.membershipOrganizationForeignKey,
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }),
    // A role cannot be deleted while assigned.
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.membershipRoleForeignKey,
      columns: [table.roleId],
      foreignColumns: [roles.id],
    }).onDelete('restrict'),
    pgPolicy(ORGANIZATIONS_POLICIES.memberships, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${table.accountId} = ${currentAccount}`,
    }),
  ],
);

// Accounts for which an organization was created automatically: at most once per account.
export const autoCreatedOrganizations = pgTable('auto_created_organizations', {
  accountId: text('account_id').primaryKey(),
  organizationId: text('organization_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
});

// The instance's organization settings: a single row.
export const organizationSettings = pgTable(
  'organization_settings',
  {
    id: smallint('id').primaryKey().default(ORGANIZATION_SETTINGS_ROW_ID),
    autoCreateOrganization: boolean('auto_create_organization').notNull(),
    defaultOrganizationName: text('default_organization_name').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      ORGANIZATIONS_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(ORGANIZATION_SETTINGS_ROW_ID))}`,
    ),
  ],
);
