import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  COLLECTION_POLICIES,
  INDEXED_VALUE_MAX_BYTES,
  OWNER_KINDS,
} from '../domain/data.constants.js';
import type { CollectionPolicy, FieldDefinition, OwnerKind } from '../domain/data.types.js';
import {
  CROSS_TENANT_VALUE,
  DATA_CONSTRAINTS,
  DATA_POLICIES,
  TENANT_SETTING_NAMES,
} from './data.constants.js';

// Private to the data domain (ADR-014 § 2). Collections are instance data; records and their key
// rows are tenant-owned when an organization or project owns them, with row level security forced
// in the migration. Every constraint is static: no collection ever adds a table or an index.

const currentOrganization = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.organizationId}', true)`,
);
const crossTenant = sql.raw(
  `current_setting('${TENANT_SETTING_NAMES.crossTenant}', true) = '${CROSS_TENANT_VALUE}'`,
);
const inList = (values: readonly string[]) =>
  sql.raw(values.map((value) => `'${value}'`).join(', '));
const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
};

// The application a row belongs to (#324): by default the transaction's (current_application_id(),
// created by the shared migrations); none when none is set, so the insert fails.
const applicationId = () =>
  text('application_id')
    .notNull()
    .default(sql`current_application_id()`);

// Whether a row belongs to the current application (#324): current_application_id() is the
// transaction's application, null when none is set, which matches no row.
const sameApplication = (column: AnyPgColumn) => sql`${column} = current_application_id()`;

export const appCollections = pgTable(
  'app_collections',
  {
    key: text('key').notNull(),
    applicationId: applicationId(),
    owner: text('owner').$type<OwnerKind>().notNull(),
    onePerOwner: boolean('one_per_owner').notNull(),
    policy: text('policy').$type<CollectionPolicy>().notNull(),
    audited: boolean('audited').notNull(),
    deprecated: boolean('deprecated').notNull(),
    maxRecords: integer('max_records').notNull(),
    fields: jsonb('fields').$type<Record<string, FieldDefinition>>().notNull(),
    version: integer('version').notNull(),
    ...timestamps,
  },
  (table) => [
    // A collection's key names it within its application (#324).
    primaryKey({ name: 'app_collections_pk', columns: [table.applicationId, table.key] }),
    check(DATA_CONSTRAINTS.collectionOwnerCheck, sql`${table.owner} in (${inList(OWNER_KINDS)})`),
    check(
      DATA_CONSTRAINTS.collectionPolicyCheck,
      sql`${table.policy} in (${inList(COLLECTION_POLICIES)})`,
    ),
    check(
      DATA_CONSTRAINTS.collectionOnePerOwnerCheck,
      sql`not ${table.onePerOwner} or ${table.owner} <> 'instance'`,
    ),
    // The rows of the current application only (#324).
    pgPolicy('app_collections_application', {
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// A project record also carries its project's organization (projects never move), so row level
// security applies to it. `owner_slot` holds the owner's id only in onePerOwner collections: null
// elsewhere, and nulls never conflict, so one static constraint serves exactly those collections.
export const appRecords = pgTable(
  'app_records',
  {
    id: text('id').primaryKey(),
    applicationId: applicationId(),
    collection: text('collection').notNull(),
    organizationId: text('organization_id'),
    projectId: text('project_id'),
    ownerSlot: text('owner_slot'),
    data: jsonb('data').$type<Record<string, unknown>>().notNull(),
    version: integer('version').notNull(),
    definitionVersion: integer('definition_version').notNull(),
    // The credential that wrote the record: durable, unlike the best-effort audit log.
    createdBy: text('created_by').notNull(),
    updatedBy: text('updated_by').notNull(),
    ...timestamps,
  },
  (table) => [
    // A record belongs to a collection of its own application (#324).
    foreignKey({
      name: 'app_records_collection_fk',
      columns: [table.applicationId, table.collection],
      foreignColumns: [appCollections.applicationId, appCollections.key],
    }),
    unique(DATA_CONSTRAINTS.recordIdCollectionUnique).on(
      table.id,
      table.collection,
      table.applicationId,
    ),
    unique(DATA_CONSTRAINTS.recordOwnerSlotUnique).on(
      table.applicationId,
      table.collection,
      table.ownerSlot,
    ),
    index(DATA_CONSTRAINTS.recordOrganizationIndex).on(table.collection, table.organizationId),
    index(DATA_CONSTRAINTS.recordProjectIndex).on(table.collection, table.projectId),
    check(
      DATA_CONSTRAINTS.recordProjectOrganizationCheck,
      sql`${table.projectId} is null or ${table.organizationId} is not null`,
    ),
    check(
      DATA_CONSTRAINTS.recordOwnerSlotCheck,
      sql`${table.ownerSlot} is null or ${table.ownerSlot} = coalesce(${table.projectId}, ${table.organizationId})`,
    ),
    pgPolicy(DATA_POLICIES.records, {
      for: 'all',
      using: sql`${table.organizationId} = ${currentOrganization} or ${crossTenant}`,
    }),
    // Narrows the policies above to the current application (#324).
    pgPolicy('app_records_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);

// One row per unique or indexed field a record holds, `unique` copied from the definition. Row
// level security follows its record. Its application is its record's, held by the foreign key so
// that it can never disagree, and only there to keep unique values per application (#324). The
// partial unique index only sees unique rows: an indexed field never becomes unique by accident,
// and of two concurrent writes of one unique value exactly one commits (ADR-014 § 2).
export const appRecordKeys = pgTable(
  'app_record_keys',
  {
    recordId: text('record_id').notNull(),
    applicationId: applicationId(),
    collection: text('collection').notNull(),
    field: text('field').notNull(),
    value: text('value').notNull(),
    unique: boolean('unique').notNull(),
  },
  (table) => [
    primaryKey({ name: DATA_CONSTRAINTS.keyPrimaryKey, columns: [table.recordId, table.field] }),
    // A key row belongs to a record of the same collection and application, and goes with it.
    foreignKey({
      name: DATA_CONSTRAINTS.keyRecordForeignKey,
      columns: [table.recordId, table.collection, table.applicationId],
      foreignColumns: [appRecords.id, appRecords.collection, appRecords.applicationId],
    }).onDelete('cascade'),
    uniqueIndex(DATA_CONSTRAINTS.keyUniqueValue)
      .on(table.applicationId, table.collection, table.field, table.value)
      .where(sql`${table.unique}`),
    index(DATA_CONSTRAINTS.keyLookupIndex).on(
      table.applicationId,
      table.collection,
      table.field,
      table.value,
    ),
    check(
      DATA_CONSTRAINTS.keyValueBytesCheck,
      sql`octet_length(${table.value}) <= ${sql.raw(String(INDEXED_VALUE_MAX_BYTES))}`,
    ),
    // Visible exactly when its record is: the record's own policy decides, so a key row has no
    // tenant of its own that could disagree with its record's.
    pgPolicy(DATA_POLICIES.keys, {
      for: 'all',
      using: sql`exists (select 1 from ${appRecords} where ${appRecords.id} = ${table.recordId})`,
    }),
    // Narrows the policy above to the current application (#324).
    pgPolicy('app_record_keys_application', {
      as: 'restrictive',
      for: 'all',
      using: sameApplication(table.applicationId),
      withCheck: sameApplication(table.applicationId),
    }),
  ],
);
