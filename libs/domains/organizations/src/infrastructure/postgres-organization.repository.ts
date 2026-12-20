import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNull,
  lt,
  notInArray,
  sql,
} from 'drizzle-orm';
import { type Database, type DatabaseTransaction, Keyset, withTenantContext } from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import { BUILT_IN_ROLE_IDS } from '../domain/organizations.constants.js';
import type {
  AccessCursorName,
  AccountStanding,
  MemberAccess,
  OrganizationListCriteria,
  OrganizationListing,
  OrganizationRepository,
  OrganizationSummary,
} from '../application/organizations.types.js';
import type { Membership } from '../domain/membership.js';
import type { Organization } from '../domain/organization.js';
import { toMembership, toOrganization, toRole } from './organizations.mapping.js';
import { customPermissionsOfApplication } from './postgres-role.repository.js';
import {
  autoCreatedOrganizations,
  organizationMemberships,
  organizations,
  roles,
  organizationLogos,
} from './organizations.schema.js';
import { memberJoined, organizationDeleted } from '../domain/organization-activity.js';
import type { OrganizationEventWriter } from './organizations.types.js';
import { PostgresOrganizationEvents } from './postgres-organization-events.js';

export class PostgresOrganizationRepository implements OrganizationRepository {
  private readonly events: PostgresOrganizationEvents;
  // An account's organizations, oldest membership first, as `listForAccount`.
  private readonly byMembershipAge = new Keyset([
    { column: organizationMemberships.createdAt, kind: 'instant' },
    { column: organizationMemberships.id, kind: 'text' },
  ]);

  constructor(
    private readonly db: Database,
    outbound: OrganizationEventWriter,
  ) {
    this.events = new PostgresOrganizationEvents(outbound);
  }

  listForAccount(accountId: string): Promise<MemberAccess[]> {
    return withTenantContext(this.db, { accountId }, (tx) => this.accesses(tx, accountId));
  }

  listPageForAccount(
    accountId: string,
    request: PageRequest,
    namedBy: AccessCursorName,
  ): Promise<Positioned<MemberAccess>[]> {
    return withTenantContext(this.db, { accountId }, async (tx) => {
      const mine = and(
        eq(organizationMemberships.accountId, accountId),
        isNull(organizations.deletedAt),
      );
      const rows = await this.byMembershipAge.read(request, {
        locate: async (id) => {
          const [found] = await tx
            .select({ position: this.byMembershipAge.position })
            .from(organizationMemberships)
            .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
            .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
            .where(
              and(
                mine,
                eq(namedBy === 'organization' ? organizations.id : organizationMemberships.id, id),
              ),
            );
          return found?.position;
        },
        rows: ({ after, limit, offset }) =>
          tx
            .select({
              organization: organizations,
              membership: organizationMemberships,
              role: roles,
              customOfApplication: customPermissionsOfApplication(),
              position: this.byMembershipAge.position,
            })
            .from(organizationMemberships)
            .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
            .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
            .where(and(mine, after))
            .orderBy(...this.byMembershipAge.orderBy)
            .limit(limit)
            .offset(offset),
      });
      return rows.map(({ item, key }) => ({
        item: {
          organization: toOrganization(item.organization),
          membership: toMembership(item.membership),
          role: toRole(item.role, item.customOfApplication),
        },
        key,
      }));
    });
  }

  // Two probes that stop at the first row, whatever the number of organizations.
  standingOf(accountId: string): Promise<AccountStanding> {
    return withTenantContext(this.db, { accountId }, async (tx) => {
      const memberOf = (personal: boolean) =>
        tx
          .select({ id: organizationMemberships.id })
          .from(organizationMemberships)
          .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
          .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
          .where(
            and(
              eq(organizationMemberships.accountId, accountId),
              isNull(organizations.deletedAt),
              personal ? eq(organizations.kind, 'PERSONAL') : undefined,
            ),
          )
          .limit(1);
      const [member, personal] = [await memberOf(false), await memberOf(true)];
      return { member: member.length > 0, personal: personal.length > 0 };
    });
  }

  async findAccess(organizationId: string, accountId: string): Promise<MemberAccess | null> {
    const [access] = await withTenantContext(this.db, { accountId }, (tx) =>
      this.accesses(tx, accountId, organizationId),
    );
    return access ?? null;
  }

  async findById(organizationId: string): Promise<Organization | null> {
    const [row] = await withTenantContext(this.db, { organizationId }, (tx) =>
      tx
        .select()
        .from(organizations)
        .where(and(eq(organizations.id, organizationId), isNull(organizations.deletedAt))),
    );
    return row ? toOrganization(row) : null;
  }

  async findSummary(organizationId: string): Promise<OrganizationSummary | null> {
    const [row] = await withTenantContext(this.db, { organizationId }, (tx) =>
      tx
        .select({ kind: organizations.kind, name: organizations.name })
        .from(organizations)
        .where(and(eq(organizations.id, organizationId), isNull(organizations.deletedAt))),
    );
    return row ?? null;
  }

  async create(organization: Organization, owner: Membership): Promise<void> {
    await withTenantContext(this.db, { organizationId: organization.id }, async (tx) => {
      await tx.insert(organizations).values(organization.toState());
      await tx.insert(organizationMemberships).values(owner.toState());
      await this.events.record(tx, [memberJoined(owner.toState(), 'creation')]);
    });
  }

  createPersonal(organization: Organization, owner: Membership): Promise<boolean> {
    return withTenantContext(this.db, { organizationId: organization.id }, async (tx) => {
      // The database keeps one per account: a concurrent or existing one wins.
      const inserted = await tx
        .insert(organizations)
        .values(organization.toState())
        .onConflictDoNothing()
        .returning({ id: organizations.id });
      if (inserted.length === 0) {
        return false;
      }
      await tx.insert(organizationMemberships).values(owner.toState());
      await this.events.record(tx, [memberJoined(owner.toState(), 'creation')]);
      return true;
    });
  }

  createAutomatically(organization: Organization, owner: Membership): Promise<boolean> {
    return withTenantContext(this.db, { organizationId: organization.id }, async (tx) => {
      // Concurrent first visits wait on this key: only one creates the organization.
      const claimed = await tx
        .insert(autoCreatedOrganizations)
        .values({
          accountId: owner.accountId,
          organizationId: organization.id,
          createdAt: organization.toState().createdAt,
        })
        .onConflictDoNothing()
        .returning({ accountId: autoCreatedOrganizations.accountId });
      if (claimed.length === 0) {
        return false;
      }
      await tx.insert(organizations).values(organization.toState());
      await tx.insert(organizationMemberships).values(owner.toState());
      await this.events.record(tx, [memberJoined(owner.toState(), 'creation')]);
      return true;
    });
  }

  async save(organization: Organization): Promise<void> {
    const { id, ...state } = organization.toState();
    await withTenantContext(this.db, { organizationId: id }, (tx) =>
      tx.update(organizations).set(state).where(eq(organizations.id, id)),
    );
  }

  // The event is written with the deletion, once: deleting again changes nothing and emits nothing.
  async delete(organization: Organization): Promise<void> {
    const { id, ...state } = organization.toState();
    await withTenantContext(this.db, { organizationId: id }, async (tx) => {
      const deleted = await tx
        .update(organizations)
        .set(state)
        .where(and(eq(organizations.id, id), isNull(organizations.deletedAt)))
        .returning({ id: organizations.id });
      if (deleted.length > 0) {
        // A deleted organization's logo is not served any more (ADR-026 § 3).
        await tx.delete(organizationLogos).where(eq(organizationLogos.organizationId, id));
        await this.events.record(tx, organizationDeleted(organization.toState()));
      }
    });
  }

  list(criteria: OrganizationListCriteria): Promise<OrganizationListing[]> {
    return withTenantContext(this.db, { crossTenant: true }, async (tx) => {
      const members = tx
        .select({ value: count() })
        .from(organizationMemberships)
        .where(eq(organizationMemberships.organizationId, organizations.id));
      const owner = tx
        .select({ accountId: organizationMemberships.accountId })
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.organizationId, organizations.id),
            eq(organizationMemberships.roleId, BUILT_IN_ROLE_IDS.owner),
          ),
        )
        .orderBy(asc(organizationMemberships.createdAt), asc(organizationMemberships.id))
        .limit(1);
      const rows = await tx
        .select({
          organization: organizations,
          ownerAccountId: sql<string | null>`(${owner})`,
          memberCount: sql<number>`(${members})::int`,
        })
        .from(organizations)
        .where(
          and(
            isNull(organizations.deletedAt),
            criteria.before === undefined ? undefined : lt(organizations.id, criteria.before),
            criteria.organizationId === undefined
              ? undefined
              : eq(organizations.id, criteria.organizationId),
            criteria.organizationIds === undefined
              ? undefined
              : inArray(organizations.id, criteria.organizationIds),
            criteria.excludeOrganizationIds === undefined ||
              criteria.excludeOrganizationIds.length === 0
              ? undefined
              : notInArray(organizations.id, criteria.excludeOrganizationIds),
            criteria.nameContains === undefined
              ? undefined
              : ilike(organizations.name, `%${escapeLike(criteria.nameContains)}%`),
            criteria.ownerAccountId === undefined
              ? undefined
              : exists(
                  tx
                    .select({ id: organizationMemberships.id })
                    .from(organizationMemberships)
                    .where(
                      and(
                        eq(organizationMemberships.organizationId, organizations.id),
                        eq(organizationMemberships.accountId, criteria.ownerAccountId),
                        eq(organizationMemberships.roleId, BUILT_IN_ROLE_IDS.owner),
                      ),
                    ),
                ),
          ),
        )
        .orderBy(desc(organizations.id))
        .limit(criteria.limit);
      return rows.map((row) => ({
        organization: toOrganization(row.organization),
        ownerAccountId: row.ownerAccountId,
        memberCount: row.memberCount,
      }));
    });
  }

  private async accesses(
    tx: DatabaseTransaction,
    accountId: string,
    organizationId?: string,
  ): Promise<MemberAccess[]> {
    const rows = await tx
      .select({
        organization: organizations,
        membership: organizationMemberships,
        role: roles,
        customOfApplication: customPermissionsOfApplication(),
      })
      .from(organizationMemberships)
      .innerJoin(organizations, eq(organizations.id, organizationMemberships.organizationId))
      .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
      .where(
        and(
          eq(organizationMemberships.accountId, accountId),
          isNull(organizations.deletedAt),
          organizationId === undefined ? undefined : eq(organizations.id, organizationId),
        ),
      )
      .orderBy(asc(organizationMemberships.createdAt), asc(organizationMemberships.id));
    return rows.map((row) => ({
      organization: toOrganization(row.organization),
      membership: toMembership(row.membership),
      role: toRole(row.role, row.customOfApplication),
    }));
  }
}

// `%`, `_` and backslashes in a searched name match themselves.
function escapeLike(value: string): string {
  return value.replaceAll(/[\\%_]/g, (character) => `\\${character}`);
}
