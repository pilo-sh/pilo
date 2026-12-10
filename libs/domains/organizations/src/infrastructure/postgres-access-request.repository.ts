import { and, eq } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  Keyset,
  uniqueViolationConstraint,
  withTenantContext,
} from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import type {
  AccessRequestRepository,
  InvitationWriteResult,
} from '../application/organizations.types.js';
import type { AccessRequest } from '../domain/access-request.js';
import type { Membership } from '../domain/membership.js';
import { ORGANIZATIONS_CONSTRAINTS } from './organizations.constants.js';
import { toAccessRequest } from './organizations.mapping.js';
import { organizationAccessRequests, organizationMemberships } from './organizations.schema.js';
import { memberJoined } from '../domain/organization-activity.js';
import type { OrganizationEventWriter } from './organizations.types.js';
import { PostgresOrganizationEvents } from './postgres-organization-events.js';

export class PostgresAccessRequestRepository implements AccessRequestRepository {
  private readonly events: PostgresOrganizationEvents;
  // Oldest first.
  private readonly byAge = new Keyset([
    { column: organizationAccessRequests.createdAt, kind: 'instant' },
    { column: organizationAccessRequests.id, kind: 'text' },
  ]);

  constructor(
    private readonly db: Database,
    outbound: OrganizationEventWriter,
  ) {
    this.events = new PostgresOrganizationEvents(outbound);
  }

  async findById(organizationId: string, requestId: string): Promise<AccessRequest | null> {
    const [row] = await withTenantContext(this.db, { organizationId }, (tx) =>
      tx
        .select()
        .from(organizationAccessRequests)
        .where(
          and(
            eq(organizationAccessRequests.organizationId, organizationId),
            eq(organizationAccessRequests.id, requestId),
          ),
        ),
    );
    return row ? toAccessRequest(row) : null;
  }

  async findOwn(accountId: string, requestId: string): Promise<AccessRequest | null> {
    const [row] = await withTenantContext(this.db, { accountId }, (tx) =>
      tx
        .select()
        .from(organizationAccessRequests)
        .where(
          and(
            eq(organizationAccessRequests.accountId, accountId),
            eq(organizationAccessRequests.id, requestId),
          ),
        ),
    );
    return row ? toAccessRequest(row) : null;
  }

  async findPending(organizationId: string, accountId: string): Promise<AccessRequest | null> {
    const [row] = await withTenantContext(this.db, { accountId }, (tx) =>
      tx
        .select()
        .from(organizationAccessRequests)
        .where(
          and(
            eq(organizationAccessRequests.organizationId, organizationId),
            eq(organizationAccessRequests.accountId, accountId),
            eq(organizationAccessRequests.status, 'pending'),
          ),
        ),
    );
    return row ? toAccessRequest(row) : null;
  }

  async listPendingOf(accountId: string): Promise<AccessRequest[]> {
    const rows = await withTenantContext(this.db, { accountId }, (tx) =>
      tx
        .select()
        .from(organizationAccessRequests)
        .where(
          and(
            eq(organizationAccessRequests.accountId, accountId),
            eq(organizationAccessRequests.status, 'pending'),
          ),
        ),
    );
    return rows.map(toAccessRequest);
  }

  listPendingPage(
    organizationId: string,
    request: PageRequest,
  ): Promise<Positioned<AccessRequest>[]> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      const rows = await this.byAge.readTable(tx, request, {
        table: organizationAccessRequests,
        id: organizationAccessRequests.id,
        scope: and(
          eq(organizationAccessRequests.organizationId, organizationId),
          eq(organizationAccessRequests.status, 'pending'),
        ),
      });
      return rows.map(({ item, key }) => ({ item: toAccessRequest(item), key }));
    });
  }

  // The requester writes their own request (account context).
  async insert(request: AccessRequest): Promise<InvitationWriteResult> {
    try {
      await withTenantContext(this.db, { accountId: request.accountId }, (tx) =>
        tx.insert(organizationAccessRequests).values(request.toState()),
      );
      return 'saved';
    } catch (error) {
      if (
        uniqueViolationConstraint(error) === ORGANIZATIONS_CONSTRAINTS.uniquePendingAccessRequest
      ) {
        return 'pending_exists';
      }
      throw error;
    }
  }

  async save(request: AccessRequest): Promise<void> {
    await withTenantContext(
      this.db,
      { organizationId: request.organizationId, accountId: request.accountId },
      (tx) => this.update(tx, request),
    );
  }

  accept(request: AccessRequest, membership: Membership): Promise<boolean> {
    return withTenantContext(this.db, { organizationId: request.organizationId }, async (tx) => {
      await this.update(tx, request);
      const inserted = await tx
        .insert(organizationMemberships)
        .values(membership.toState())
        .onConflictDoNothing()
        .returning({ id: organizationMemberships.id });
      if (inserted.length > 0) {
        await this.events.record(tx, [
          memberJoined(membership.toState(), 'access_request', request.toState().decidedBy),
        ]);
      }
      return inserted.length > 0;
    });
  }

  private update(tx: DatabaseTransaction, request: AccessRequest) {
    const {
      id,
      organizationId: _organizationId,
      accountId: _accountId,
      createdAt: _createdAt,
      ...state
    } = request.toState();
    return tx
      .update(organizationAccessRequests)
      .set(state)
      .where(eq(organizationAccessRequests.id, id));
  }
}
