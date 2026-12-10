import { and, asc, count, eq, gt } from 'drizzle-orm';
import { type Database, type DatabaseTransaction, Keyset, withTenantContext } from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import type {
  LockedMemberships,
  MemberPageCriteria,
  MembershipRepository,
} from '../application/organizations.types.js';
import type { Membership } from '../domain/membership.js';
import { memberRemoved, memberRoleChanged } from '../domain/organization-activity.js';
import { toMembership } from './organizations.mapping.js';
import { organizationMemberships, organizations } from './organizations.schema.js';
import type { OrganizationEventWriter } from './organizations.types.js';
import { PostgresOrganizationEvents } from './postgres-organization-events.js';

export class PostgresMembershipRepository implements MembershipRepository {
  private readonly events: PostgresOrganizationEvents;
  // Oldest first, as `list`.
  private readonly byAge = new Keyset([
    { column: organizationMemberships.createdAt, kind: 'instant' },
    { column: organizationMemberships.id, kind: 'text' },
  ]);

  constructor(
    private readonly db: Database,
    outbound: OrganizationEventWriter,
  ) {
    this.events = new PostgresOrganizationEvents(outbound);
  }

  list(organizationId: string): Promise<Membership[]> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      const rows = await tx
        .select()
        .from(organizationMemberships)
        .where(eq(organizationMemberships.organizationId, organizationId))
        .orderBy(asc(organizationMemberships.createdAt), asc(organizationMemberships.id));
      return rows.map(toMembership);
    });
  }

  listPage(organizationId: string, request: PageRequest): Promise<Positioned<Membership>[]> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      const rows = await this.byAge.readTable(tx, request, {
        table: organizationMemberships,
        id: organizationMemberships.id,
        scope: eq(organizationMemberships.organizationId, organizationId),
      });
      return rows.map(({ item, key }) => ({ item: toMembership(item), key }));
    });
  }

  page(organizationId: string, criteria: MemberPageCriteria): Promise<Membership[]> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      const rows = await tx
        .select()
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.organizationId, organizationId),
            criteria.after === undefined
              ? undefined
              : gt(organizationMemberships.id, criteria.after),
          ),
        )
        .orderBy(asc(organizationMemberships.id))
        .limit(criteria.limit);
      return rows.map(toMembership);
    });
  }

  async isMember(organizationId: string, accountId: string): Promise<boolean> {
    const rows = await withTenantContext(this.db, { organizationId }, (tx) =>
      tx
        .select({ id: organizationMemberships.id })
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.organizationId, organizationId),
            eq(organizationMemberships.accountId, accountId),
          ),
        ),
    );
    return rows.length > 0;
  }

  // Locks the organization row: changes to its memberships are serialized.
  change<T>(organizationId: string, work: (members: LockedMemberships) => Promise<T>): Promise<T> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, organizationId))
        .for('update');
      return work(this.locked(tx, organizationId));
    });
  }

  private locked(tx: DatabaseTransaction, organizationId: string): LockedMemberships {
    const inOrganization = (id: string) =>
      and(
        eq(organizationMemberships.id, id),
        eq(organizationMemberships.organizationId, organizationId),
      );
    return {
      findById: async (id) => {
        const [row] = await tx.select().from(organizationMemberships).where(inOrganization(id));
        return row ? toMembership(row) : null;
      },
      countWithRole: async (roleId) => {
        const [row] = await tx
          .select({ total: count() })
          .from(organizationMemberships)
          .where(
            and(
              eq(organizationMemberships.organizationId, organizationId),
              eq(organizationMemberships.roleId, roleId),
            ),
          );
        return row?.total ?? 0;
      },
      save: async (membership, actorAccountId) => {
        const { id, roleId, updatedAt } = membership.toState();
        const [before] = await tx.select().from(organizationMemberships).where(inOrganization(id));
        await tx
          .update(organizationMemberships)
          .set({ roleId, updatedAt })
          .where(inOrganization(id));
        if (before) {
          await this.events.record(
            tx,
            memberRoleChanged(
              toMembership(before).toState(),
              membership.toState(),
              actorAccountId ?? null,
            ),
          );
        }
      },
      delete: async (id, actorAccountId) => {
        const removed = await tx
          .delete(organizationMemberships)
          .where(inOrganization(id))
          .returning();
        await this.events.record(
          tx,
          removed.map((row) =>
            memberRemoved(toMembership(row).toState(), actorAccountId ?? null, new Date()),
          ),
        );
      },
    };
  }
}
