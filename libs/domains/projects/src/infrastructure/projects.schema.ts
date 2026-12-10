import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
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
  INVITATION_STATUSES,
  PROJECT_VISIBILITIES,
} from '../domain/projects.constants.js';
import type { ProjectMetadata } from '../domain/projects.types.js';
import {
  CROSS_TENANT_VALUE,
  PROJECT_SETTINGS_ROW_ID,
  PROJECTS_CONSTRAINTS,
  PROJECTS_POLICIES,
  TENANT_SETTING_NAMES,
} from './projects.constants.js';

// Private to the projects domain. Row level security is forced in the migration.

const currentOrganization = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.organizationId}', true)`,
);
const currentAccount = sql.raw(`current_setting('${TENANT_SETTING_NAMES.accountId}', true)`);
const currentProject = sql.raw(`current_setting('${TENANT_SETTING_NAMES.projectId}', true)`);
const currentEmail = sql.raw(`current_setting('${TENANT_SETTING_NAMES.accountEmail}', true)`);
const currentTokenHash = sql.raw(`current_setting('${TENANT_SETTING_NAMES.tokenHash}', true)`);
const crossTenant = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.crossTenant}', true) = '${CROSS_TENANT_VALUE}'`,
);

function inList(values: readonly string[]) {
  return sql.raw(values.map((value) => `'${value}'`).join(', '));
}

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

// Tenant-owned: visible within the organization's context, by id when a use case reads one
// project before checking rights, to its project members, and to people holding one of its
// invitations (to show its name).
export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    // Organization id; no foreign key across domains.
    organizationId: text('organization_id').notNull(),
    name: text('name').notNull(),
    visibility: text('visibility').notNull(),
    externalReference: text('external_reference'),
    metadata: jsonb('metadata').$type<ProjectMetadata>().notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedBy: text('deleted_by'),
  },
  (table) => [
    check(
      PROJECTS_CONSTRAINTS.visibilityCheck,
      sql`${table.visibility} in (${inList(PROJECT_VISIBILITIES)})`,
    ),
    index(PROJECTS_CONSTRAINTS.organizationIndex).on(table.organizationId, table.updatedAt),
    pgPolicy(PROJECTS_POLICIES.projects, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${table.id} = ${currentProject} or ${table.id} in (select project_id from project_members where account_id = ${currentAccount}) or ${table.id} in (select project_id from project_invitations where token_hash = ${currentTokenHash} or email = ${currentEmail})`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('projects_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Tenant-owned: visible within the organization's or the project's context, and to the
// account itself.
export const projectMembers = pgTable(
  'project_members',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    projectId: text('project_id').notNull(),
    organizationId: text('organization_id').notNull(),
    accountId: text('account_id').notNull(),
    roleId: text('role_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    unique(PROJECTS_CONSTRAINTS.uniqueMember).on(table.projectId, table.accountId),
    index(PROJECTS_CONSTRAINTS.memberAccountIndex).on(table.accountId),
    // The members of a project, oldest first, read page by page (#415).
    index(PROJECTS_CONSTRAINTS.memberPageIndex).on(table.projectId, table.createdAt, table.id),
    foreignKey({
      name: PROJECTS_CONSTRAINTS.memberProjectForeignKey,
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }),
    // Cross-tenant: the admin's member count per project role (#219).
    pgPolicy(PROJECTS_POLICIES.members, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${table.projectId} = ${currentProject} or ${table.accountId} = ${currentAccount} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('project_members_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Personal: each account sees its own pins only.
export const projectPins = pgTable(
  'project_pins',
  {
    accountId: text('account_id').notNull(),
    applicationId: applicationId(),
    projectId: text('project_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: PROJECTS_CONSTRAINTS.pinPrimaryKey,
      columns: [table.accountId, table.projectId],
    }),
    // A pin has no meaning without its project: it goes with it (#408). The account is another
    // domain's, so no foreign key names it: its pins are removed when it is released.
    foreignKey({
      name: PROJECTS_CONSTRAINTS.pinProjectForeignKey,
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }).onDelete('cascade'),
    pgPolicy(PROJECTS_POLICIES.pins, {
      for: 'all',
      using: sql`${table.accountId} = ${currentAccount}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('project_pins_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

export const projectSettings = pgTable(
  'project_settings',
  {
    id: smallint('id').notNull().default(PROJECT_SETTINGS_ROW_ID),
    applicationId: applicationId(),
    defaultVisibility: text('default_visibility').notNull(),
    invitationUrlTemplate: text('invitation_url_template'),
    accessRequestUrlTemplate: text('access_request_url_template'),
    invitationsGrantAccess: boolean('invitations_grant_access').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    // One row per application (#324).
    primaryKey({ name: 'project_settings_pk', columns: [table.applicationId, table.id] }),
    check(
      PROJECTS_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(PROJECT_SETTINGS_ROW_ID))}`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('project_settings_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Tenant-owned: visible within the project's context, and to the invitee through the link
// token or their email address.
export const projectInvitations = pgTable(
  'project_invitations',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    projectId: text('project_id').notNull(),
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
    unique(PROJECTS_CONSTRAINTS.uniqueInvitationTokenHash).on(table.tokenHash),
    // One pending invitation per project and email.
    uniqueIndex(PROJECTS_CONSTRAINTS.uniquePendingInvitation)
      .on(table.projectId, table.email)
      .where(sql`${table.status} = 'pending'`),
    index(PROJECTS_CONSTRAINTS.invitationEmailIndex).on(table.email),
    // The pending invitations of a project, oldest first, read page by page (#415).
    index(PROJECTS_CONSTRAINTS.invitationPageIndex)
      .on(table.projectId, table.createdAt, table.id)
      .where(sql`${table.status} = 'pending'`),
    check(
      PROJECTS_CONSTRAINTS.invitationStatusCheck,
      sql`${table.status} in (${inList(INVITATION_STATUSES)})`,
    ),
    foreignKey({
      name: PROJECTS_CONSTRAINTS.invitationProjectForeignKey,
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }),
    pgPolicy(PROJECTS_POLICIES.invitations, {
      for: 'all',
      using: sql`${table.projectId} = ${currentProject} or ${table.tokenHash} = ${currentTokenHash} or ${table.email} = ${currentEmail}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('project_invitations_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// Tenant-owned: visible within the project's context, and to the requester.
export const projectAccessRequests = pgTable(
  'project_access_requests',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    projectId: text('project_id').notNull(),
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
    // One pending request per project and person.
    uniqueIndex(PROJECTS_CONSTRAINTS.uniquePendingAccessRequest)
      .on(table.projectId, table.accountId)
      .where(sql`${table.status} = 'pending'`),
    index(PROJECTS_CONSTRAINTS.accessRequestAccountIndex).on(table.accountId),
    // The pending requests of a project, oldest first, read page by page (#415).
    index(PROJECTS_CONSTRAINTS.accessRequestPageIndex)
      .on(table.projectId, table.createdAt, table.id)
      .where(sql`${table.status} = 'pending'`),
    check(
      PROJECTS_CONSTRAINTS.accessRequestStatusCheck,
      sql`${table.status} in (${inList(ACCESS_REQUEST_STATUSES)})`,
    ),
    foreignKey({
      name: PROJECTS_CONSTRAINTS.accessRequestProjectForeignKey,
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }),
    pgPolicy(PROJECTS_POLICIES.accessRequests, {
      for: 'all',
      using: sql`${table.projectId} = ${currentProject} or ${table.accountId} = ${currentAccount}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('project_access_requests_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
