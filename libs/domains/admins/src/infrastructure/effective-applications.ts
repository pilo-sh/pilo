import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/pg-core';
import { applications, type DatabaseTransaction } from '@pilo/database';
import { CURRENT_ADMIN_SETTING } from './admins.constants.js';
import {
  adminMemberships,
  applicationGroupApplications,
  applicationGroupMemberships,
  applicationGroups,
} from './admins.schema.js';
import type { EffectiveApplicationRow } from './admins.types.js';

// The applications a person administers with their role in each, by name: the one place that
// says where a role comes from (ADR-022 § 9). An application outside any group gives the role
// held in the application itself; a grouped one gives the role held in its group and nothing
// else, so a role left in the application itself is never read. Read by the guard at each
// request, by `GET /v1/admin/me` and by the operator's listing: nothing keeps a copy.
export async function effectiveApplicationsOf(
  tx: DatabaseTransaction,
  adminId: string,
): Promise<EffectiveApplicationRow[]> {
  // Their memberships in every application (admin_memberships_own), nobody else's.
  await tx.execute(sql`select set_config(${CURRENT_ADMIN_SETTING}, ${adminId}, true)`);
  const direct = tx
    .select({
      id: applications.id,
      slug: applications.slug,
      name: applications.name,
      role: adminMemberships.role,
      createdAt: applications.createdAt,
      groupId: sql<string | null>`null::text`.as('group_id'),
      group: sql<string | null>`null::text`.as('group_external_id'),
    })
    .from(adminMemberships)
    .innerJoin(applications, eq(applications.id, adminMemberships.applicationId))
    .leftJoin(
      applicationGroupApplications,
      eq(applicationGroupApplications.groupedApplicationId, applications.id),
    )
    .where(
      and(
        eq(adminMemberships.adminId, adminId),
        isNull(applicationGroupApplications.groupedApplicationId),
      ),
    );
  const grouped = tx
    .select({
      id: applications.id,
      slug: applications.slug,
      name: applications.name,
      role: applicationGroupMemberships.role,
      createdAt: applications.createdAt,
      groupId: sql<string | null>`${applicationGroups.id}`.as('group_id'),
      group: sql<string | null>`${applicationGroups.externalId}`.as('group_external_id'),
    })
    .from(applicationGroupMemberships)
    .innerJoin(applicationGroups, eq(applicationGroups.id, applicationGroupMemberships.groupId))
    .innerJoin(
      applicationGroupApplications,
      eq(applicationGroupApplications.groupId, applicationGroupMemberships.groupId),
    )
    .innerJoin(applications, eq(applications.id, applicationGroupApplications.groupedApplicationId))
    .where(eq(applicationGroupMemberships.adminId, adminId));
  return unionAll(direct, grouped).orderBy(asc(applications.name), asc(applications.id));
}
