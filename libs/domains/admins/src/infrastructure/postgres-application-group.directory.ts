import { and, asc, count, eq } from 'drizzle-orm';
import { applications, type Database, Keyset } from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import type {
  ApplicationGroupDetails,
  ApplicationGroupDirectory,
  GroupPrincipal,
} from '../application/admins.types.js';
import {
  admins,
  applicationGroupApplications,
  applicationGroupMemberships,
  applicationGroups,
} from './admins.schema.js';

// What an operator reads of its groups (ADR-022 § 9). Instance-level tables, like the
// applications and the admins: nothing here is read as one application.
export class PostgresApplicationGroupDirectory implements ApplicationGroupDirectory {
  // By the operator's id for the person, which is unique.
  private readonly byExternalId = new Keyset([{ column: admins.externalId, kind: 'text' }]);

  constructor(private readonly db: Database) {}

  find(externalId: string): Promise<ApplicationGroupDetails | null> {
    return this.db.transaction(async (tx) => {
      const [group] = await tx
        .select()
        .from(applicationGroups)
        .where(eq(applicationGroups.externalId, externalId));
      if (!group) {
        return null;
      }
      const held = await tx
        .select({
          id: applications.id,
          slug: applications.slug,
          name: applications.name,
          createdAt: applications.createdAt,
        })
        .from(applicationGroupApplications)
        .innerJoin(
          applications,
          eq(applications.id, applicationGroupApplications.groupedApplicationId),
        )
        .where(eq(applicationGroupApplications.groupId, group.id))
        .orderBy(asc(applications.name), asc(applications.id));
      const roles = await tx
        .select({ role: applicationGroupMemberships.role, people: count() })
        .from(applicationGroupMemberships)
        .where(eq(applicationGroupMemberships.groupId, group.id))
        .groupBy(applicationGroupMemberships.role);
      return {
        group,
        applications: held,
        principals: roles.reduce((total, { people }) => total + people, 0),
        owners: roles.find(({ role }) => role === 'owner')?.people ?? 0,
      };
    });
  }

  async principals(
    externalId: string,
    page: PageRequest,
  ): Promise<Positioned<GroupPrincipal>[] | null> {
    const [group] = await this.db
      .select({ id: applicationGroups.id })
      .from(applicationGroups)
      .where(eq(applicationGroups.externalId, externalId));
    if (!group) {
      return null;
    }
    const inGroup = eq(applicationGroupMemberships.groupId, group.id);
    const rows = await this.byExternalId.read(page, {
      locate: async (id) => {
        const [found] = await this.db
          .select({ position: this.byExternalId.position })
          .from(applicationGroupMemberships)
          .innerJoin(admins, eq(admins.id, applicationGroupMemberships.adminId))
          .where(and(inGroup, eq(admins.externalId, id)));
        return found?.position;
      },
      rows: ({ after, limit, offset }) =>
        this.db
          .select({
            externalId: admins.externalId,
            email: admins.email,
            name: admins.name,
            role: applicationGroupMemberships.role,
            position: this.byExternalId.position,
          })
          .from(applicationGroupMemberships)
          .innerJoin(admins, eq(admins.id, applicationGroupMemberships.adminId))
          .where(and(inGroup, after))
          .orderBy(...this.byExternalId.orderBy)
          .limit(limit)
          .offset(offset),
    });
    return rows.map(({ item: { position: _position, externalId: id, ...person }, key }) => ({
      // Only people the operator manages hold a role in a group: they all have its id for them.
      item: { externalId: id ?? '', ...person },
      key,
    }));
  }
}
