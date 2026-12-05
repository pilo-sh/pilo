import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import { type Database, withTenantContext } from '@pilo/database';
import type {
  ActivityQuery,
  OrganizationActivityRepository,
} from '../application/organizations.types.js';
import type {
  ActivityCategory,
  ActivityEntry,
  ActivityType,
} from '../domain/organizations.types.js';
import { organizationActivity } from './organizations.schema.js';

// The admin's read of an organization's activity (ADR-021), across organizations.
export class PostgresOrganizationActivityRepository implements OrganizationActivityRepository {
  constructor(private readonly db: Database) {}

  list(query: ActivityQuery): Promise<ActivityEntry[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const rows = await tx
        .select()
        .from(organizationActivity)
        .where(
          and(
            eq(organizationActivity.organizationId, query.organizationId),
            query.categories === undefined
              ? undefined
              : inArray(organizationActivity.category, query.categories),
            query.before === undefined ? undefined : lt(organizationActivity.id, query.before),
          ),
        )
        .orderBy(desc(organizationActivity.id))
        .limit(query.limit);
      return rows.map((row) => ({
        id: row.id,
        organizationId: row.organizationId,
        category: row.category as ActivityCategory,
        type: row.type as ActivityType,
        data: row.data,
        occurredAt: row.occurredAt,
      }));
    });
  }
}
