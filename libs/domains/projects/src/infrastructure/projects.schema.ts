import { sql } from 'drizzle-orm';
import {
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
} from 'drizzle-orm/pg-core';
import { PROJECT_VISIBILITIES } from '../domain/projects.constants.js';
import type { ProjectMetadata } from '../domain/projects.types.js';
import {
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

// Tenant-owned: visible within the organization's context, by id when a use case reads one
// project before checking rights, and to its project members.
export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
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
      sql`${table.visibility} in (${sql.raw(PROJECT_VISIBILITIES.map((value) => `'${value}'`).join(', '))})`,
    ),
    index(PROJECTS_CONSTRAINTS.organizationIndex).on(table.organizationId, table.updatedAt),
    pgPolicy(PROJECTS_POLICIES.projects, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${table.id} = ${currentProject} or ${table.id} in (select project_id from project_members where account_id = ${currentAccount})`,
    }),
  ],
);

// Tenant-owned: visible within the organization's or the project's context, and to the
// account itself.
export const projectMembers = pgTable(
  'project_members',
  {
    id: text('id').primaryKey(),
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
    foreignKey({
      name: PROJECTS_CONSTRAINTS.memberProjectForeignKey,
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }),
    pgPolicy(PROJECTS_POLICIES.members, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${table.projectId} = ${currentProject} or ${table.accountId} = ${currentAccount}`,
    }),
  ],
);

// Personal: each account sees its own pins only.
export const projectPins = pgTable(
  'project_pins',
  {
    accountId: text('account_id').notNull(),
    projectId: text('project_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: PROJECTS_CONSTRAINTS.pinPrimaryKey,
      columns: [table.accountId, table.projectId],
    }),
    foreignKey({
      name: PROJECTS_CONSTRAINTS.pinProjectForeignKey,
      columns: [table.projectId],
      foreignColumns: [projects.id],
    }),
    pgPolicy(PROJECTS_POLICIES.pins, {
      for: 'all',
      using: sql`${table.accountId} = ${currentAccount}`,
    }),
  ],
);

export const projectSettings = pgTable(
  'project_settings',
  {
    id: smallint('id').primaryKey().default(PROJECT_SETTINGS_ROW_ID),
    defaultVisibility: text('default_visibility').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    check(
      PROJECTS_CONSTRAINTS.singleSettingsRowCheck,
      sql`${table.id} = ${sql.raw(String(PROJECT_SETTINGS_ROW_ID))}`,
    ),
  ],
);
