import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  foreignKey,
  index,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  ACCESS_REQUEST_STATUSES,
  ACTIVITY_CATEGORIES,
  INVITATION_STATUSES,
  ORGANIZATION_KINDS,
  ROLE_SCOPES,
} from '../domain/organizations.constants.js';
import type { OrganizationKind } from '../domain/organizations.types.js';
import {
  CROSS_TENANT_VALUE,
  ORGANIZATIONS_CONSTRAINTS,
  ORGANIZATIONS_POLICIES,
  ORGANIZATION_SETTINGS_ROW_ID,
  STORED_LOGO_CONTENT_TYPES,
  TENANT_SETTING_NAMES,
} from './organizations.constants.js';

// Private to the organizations domain.

const currentOrganization = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.organizationId}', true)`,
);
const currentAccount = sql.raw(`current_setting('${TENANT_SETTING_NAMES.accountId}', true)`);
const currentEmail = sql.raw(`current_setting('${TENANT_SETTING_NAMES.accountEmail}', true)`);
const currentTokenHash = sql.raw(`current_setting('${TENANT_SETTING_NAMES.tokenHash}', true)`);
// Admin reads across organizations (the customers list).
const crossTenant = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.crossTenant}', true) = '${CROSS_TENANT_VALUE}'`,
);

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

function inList(values: readonly string[]) {
  return sql.raw(values.map((value) => `'${value}'`).join(', '));
}

// Tenant-owned: visible within the organization's context, to its members, and to people
// holding one of its invitations (to show its name). Row level security is forced in the
// migrations so that it also applies to the table owner.
export const organizations = pgTable(
  'organizations',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    // Existing organizations are teams (#50).
    kind: text('kind').$type<OrganizationKind>().notNull().default('TEAM'),
    name: text('name'),
    // ADR-026: a path of the API serving an uploaded image, or the application's https address.
    logoUrl: text('logo_url'),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: text('deleted_by'),
  },
  (table) => [
    check(
      ORGANIZATIONS_CONSTRAINTS.organizationKindCheck,
      sql`${table.kind} in (${inList(ORGANIZATION_KINDS)})`,
    ),
    // A team is always named; a personal organization never needs a name.
    check(
      ORGANIZATIONS_CONSTRAINTS.organizationTeamNameCheck,
      sql`${table.kind} = 'PERSONAL' or ${table.name} is not null`,
    ),
    // One PERSONAL organization at most per account (its creator and only owner).
    uniqueIndex(ORGANIZATIONS_CONSTRAINTS.uniquePersonalOrganization)
      .on(table.createdBy)
      .where(sql`${table.kind} = 'PERSONAL' and ${table.deletedAt} is null`),
    pgPolicy(ORGANIZATIONS_POLICIES.organizations, {
      for: 'all',
      using: sql`${table.id} = ${currentOrganization} or ${table.id} in (select organization_id from organization_memberships where account_id = ${currentAccount}) or ${table.id} in (select organization_id from organization_invitations where token_hash = ${currentTokenHash} or email = ${currentEmail}) or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('organizations_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// An application's roles: built-in ones (with a key, seeded by the migration for the default
// application) and custom ones. Built-in roles can be adjusted, so each application holds its own
// copy, under the same ids (#324).
export const roles = pgTable(
  'roles',
  {
    id: text('id').notNull(),
    applicationId: applicationId(),
    key: text('key'),
    name: text('name').notNull(),
    scope: text('scope').notNull(),
    permissions: text('permissions').array().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ name: 'roles_pk', columns: [table.applicationId, table.id] }),
    unique(ORGANIZATIONS_CONSTRAINTS.uniqueRoleKey).on(table.applicationId, table.key),
    unique(ORGANIZATIONS_CONSTRAINTS.uniqueRoleName).on(
      table.applicationId,
      table.scope,
      table.name,
    ),
    check(
      ORGANIZATIONS_CONSTRAINTS.roleScopeCheck,
      sql`${table.scope} in (${inList(ROLE_SCOPES)})`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('roles_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Tenant-owned: visible within the organization's context, or to the account itself.
export const organizationMemberships = pgTable(
  'organization_memberships',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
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
    // The members of an organization, oldest first, read page by page (#415).
    index(ORGANIZATIONS_CONSTRAINTS.membershipPageIndex).on(
      table.organizationId,
      table.createdAt,
      table.id,
    ),
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.membershipOrganizationForeignKey,
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }),
    // A role cannot be deleted while assigned.
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.membershipRoleForeignKey,
      columns: [table.applicationId, table.roleId],
      foreignColumns: [roles.applicationId, roles.id],
    }).onDelete('restrict'),
    pgPolicy(ORGANIZATIONS_POLICIES.memberships, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${table.accountId} = ${currentAccount} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('organization_memberships_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Accounts for which an organization was created automatically: at most once per account.
export const autoCreatedOrganizations = pgTable(
  'auto_created_organizations',
  {
    accountId: text('account_id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // The rows of the current application only (#324).
    pgPolicy('auto_created_organizations_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// The instance's organization settings: a single row.
export const organizationSettings = pgTable(
  'organization_settings',
  {
    id: smallint('id').notNull().default(ORGANIZATION_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    autoCreateOrganization: boolean('auto_create_organization').notNull(),
    personalOrganizationEnabled: boolean('personal_organization_enabled').notNull().default(false),
    ensurePersonalOrganization: boolean('ensure_personal_organization').notNull().default(false),
    teamOrganizationsEnabled: boolean('team_organizations_enabled').notNull().default(true),
    defaultOrganizationName: text('default_organization_name').notNull(),
    invitationUrlTemplate: text('invitation_url_template'),
    accessRequestUrlTemplate: text('access_request_url_template'),
    invitationsGrantAccess: boolean('invitations_grant_access').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'organization_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      ORGANIZATIONS_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(ORGANIZATION_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('organization_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Tenant-owned: visible within the organization's context, and to the invitee through the
// link token or their email address.
export const organizationInvitations = pgTable(
  'organization_invitations',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    email: text('email').notNull(),
    roleId: text('role_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    invitedBy: text('invited_by').notNull(),
    status: text('status').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    respondedBy: text('responded_by'),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(ORGANIZATIONS_CONSTRAINTS.uniqueInvitationTokenHash).on(table.tokenHash),
    // One pending invitation per organization and email.
    uniqueIndex(ORGANIZATIONS_CONSTRAINTS.uniquePendingInvitation)
      .on(table.organizationId, table.email)
      .where(sql`${table.status} = 'pending'`),
    index(ORGANIZATIONS_CONSTRAINTS.invitationEmailIndex).on(table.email),
    // The pending invitations of an organization, oldest first, read page by page (#415).
    index(ORGANIZATIONS_CONSTRAINTS.invitationPageIndex)
      .on(table.organizationId, table.createdAt, table.id)
      .where(sql`${table.status} = 'pending'`),
    check(
      ORGANIZATIONS_CONSTRAINTS.invitationStatusCheck,
      sql`${table.status} in (${inList(INVITATION_STATUSES)})`,
    ),
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.invitationOrganizationForeignKey,
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }),
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.invitationRoleForeignKey,
      columns: [table.applicationId, table.roleId],
      foreignColumns: [roles.applicationId, roles.id],
    }).onDelete('restrict'),
    pgPolicy(ORGANIZATIONS_POLICIES.invitations, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${table.tokenHash} = ${currentTokenHash} or ${table.email} = ${currentEmail}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('organization_invitations_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Tenant-owned: visible within the organization's context, and to the requester.
export const organizationAccessRequests = pgTable(
  'organization_access_requests',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    accountId: text('account_id').notNull(),
    message: text('message'),
    status: text('status').notNull(),
    roleId: text('role_id'),
    decidedBy: text('decided_by'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One pending request per organization and person.
    uniqueIndex(ORGANIZATIONS_CONSTRAINTS.uniquePendingAccessRequest)
      .on(table.organizationId, table.accountId)
      .where(sql`${table.status} = 'pending'`),
    index(ORGANIZATIONS_CONSTRAINTS.accessRequestAccountIndex).on(table.accountId),
    // The pending requests of an organization, oldest first, read page by page (#415).
    index(ORGANIZATIONS_CONSTRAINTS.accessRequestPageIndex)
      .on(table.organizationId, table.createdAt, table.id)
      .where(sql`${table.status} = 'pending'`),
    check(
      ORGANIZATIONS_CONSTRAINTS.accessRequestStatusCheck,
      sql`${table.status} in (${inList(ACCESS_REQUEST_STATUSES)})`,
    ),
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.accessRequestOrganizationForeignKey,
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }),
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.accessRequestRoleForeignKey,
      columns: [table.applicationId, table.roleId],
      foreignColumns: [roles.applicationId, roles.id],
    }).onDelete('restrict'),
    pgPolicy(ORGANIZATIONS_POLICIES.accessRequests, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${table.accountId} = ${currentAccount}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('organization_access_requests_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// What happened to each organization (ADR-021): only inserted, in the transaction of the change
// it reports, and read by the admin across organizations.
export const organizationActivity = pgTable(
  'organization_activity',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    organizationId: text('organization_id').notNull(),
    category: text('category').notNull(),
    type: text('type').notNull(),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // Newest first per organization: ids grow with time.
    index(ORGANIZATIONS_CONSTRAINTS.activityOrganizationIndex).on(table.organizationId, table.id),
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.activityOrganizationForeignKey,
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }),
    check(
      ORGANIZATIONS_CONSTRAINTS.activityCategoryCheck,
      sql`${table.category} in (${inList(ACTIVITY_CATEGORIES)})`,
    ),
    pgPolicy(ORGANIZATIONS_POLICIES.activity, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('organization_activity_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

// Uploaded logos (ADR-026): one per organization, its metadata already removed. Application-owned;
// the public route reads one by its random id, whatever its application, through the presented
// policy below (read only).
export const organizationLogos = pgTable(
  'organization_logos',
  {
    organizationId: text('organization_id').primaryKey(),
    applicationId: applicationId(),
    id: text('id').notNull(),
    contentType: text('content_type').notNull(),
    bytes: bytea('bytes').notNull(),
    digest: text('digest').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(ORGANIZATIONS_CONSTRAINTS.uniqueLogoId).on(table.id),
    check(
      ORGANIZATIONS_CONSTRAINTS.logoContentTypeCheck,
      sql`${table.contentType} in (${inList(STORED_LOGO_CONTENT_TYPES)})`,
    ),
    foreignKey({
      name: ORGANIZATIONS_CONSTRAINTS.logoOrganizationForeignKey,
      columns: [table.organizationId],
      foreignColumns: [organizations.id],
    }).onDelete('cascade'),
    // The rows of the current application only (#324).
    pgPolicy('organization_logos_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
    // The logo a public request names by its id, whatever its application: an image tag sends no
    // credential (ADR-026 § 3). Read only.
    pgPolicy('organization_logos_presented', {
      for: 'select',
      using: sql`${table.id} = ${sql.raw(`current_setting('${TENANT_SETTING_NAMES.presentedLogoId}', true)`)}`,
    }),
  ],
);
