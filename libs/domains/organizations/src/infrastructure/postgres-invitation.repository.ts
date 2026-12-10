import { and, eq, gt } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  Keyset,
  uniqueViolationConstraint,
  withTenantContext,
} from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import type {
  InvitationRepository,
  InvitationWriteResult,
} from '../application/organizations.types.js';
import type { Invitation } from '../domain/invitation.js';
import type { Membership } from '../domain/membership.js';
import { ORGANIZATIONS_CONSTRAINTS } from './organizations.constants.js';
import { toInvitation } from './organizations.mapping.js';
import { organizationInvitations, organizationMemberships } from './organizations.schema.js';
import { invitationSent, memberJoined } from '../domain/organization-activity.js';
import type { OrganizationEventWriter } from './organizations.types.js';
import { PostgresOrganizationEvents } from './postgres-organization-events.js';

export class PostgresInvitationRepository implements InvitationRepository {
  private readonly events: PostgresOrganizationEvents;
  // Oldest first.
  private readonly byAge = new Keyset([
    { column: organizationInvitations.createdAt, kind: 'instant' },
    { column: organizationInvitations.id, kind: 'text' },
  ]);

  constructor(
    private readonly db: Database,
    outbound: OrganizationEventWriter,
  ) {
    this.events = new PostgresOrganizationEvents(outbound);
  }

  async findById(organizationId: string, invitationId: string): Promise<Invitation | null> {
    const [row] = await withTenantContext(this.db, { organizationId }, (tx) =>
      tx
        .select()
        .from(organizationInvitations)
        .where(
          and(
            eq(organizationInvitations.organizationId, organizationId),
            eq(organizationInvitations.id, invitationId),
          ),
        ),
    );
    return row ? toInvitation(row) : null;
  }

  async findPendingByEmail(organizationId: string, email: string): Promise<Invitation | null> {
    const [row] = await withTenantContext(this.db, { organizationId }, (tx) =>
      tx
        .select()
        .from(organizationInvitations)
        .where(
          and(
            eq(organizationInvitations.organizationId, organizationId),
            eq(organizationInvitations.email, email),
            eq(organizationInvitations.status, 'pending'),
          ),
        ),
    );
    return row ? toInvitation(row) : null;
  }

  listPendingPage(organizationId: string, request: PageRequest): Promise<Positioned<Invitation>[]> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      const rows = await this.byAge.readTable(tx, request, {
        table: organizationInvitations,
        id: organizationInvitations.id,
        scope: and(
          eq(organizationInvitations.organizationId, organizationId),
          eq(organizationInvitations.status, 'pending'),
        ),
      });
      return rows.map(({ item, key }) => ({ item: toInvitation(item), key }));
    });
  }

  async findByTokenHash(tokenHash: string): Promise<Invitation | null> {
    const [row] = await withTenantContext(this.db, { tokenHash }, (tx) =>
      tx
        .select()
        .from(organizationInvitations)
        .where(eq(organizationInvitations.tokenHash, tokenHash)),
    );
    return row ? toInvitation(row) : null;
  }

  listWaitingPageForEmail(
    email: string,
    now: Date,
    request: PageRequest,
  ): Promise<Positioned<Invitation>[]> {
    return withTenantContext(this.db, { accountEmail: email }, async (tx) => {
      const rows = await this.byAge.readTable(tx, request, {
        table: organizationInvitations,
        id: organizationInvitations.id,
        scope: and(
          eq(organizationInvitations.email, email),
          eq(organizationInvitations.status, 'pending'),
          // Not expired: what `Invitation.statusAt` reports as pending.
          gt(organizationInvitations.expiresAt, now),
        ),
      });
      return rows.map(({ item, key }) => ({ item: toInvitation(item), key }));
    });
  }

  // In the invitee's own context: row level security shows them the invitations sent to their
  // email address and no other.
  async findByIdForEmail(invitationId: string, email: string): Promise<Invitation | null> {
    const [row] = await withTenantContext(this.db, { accountEmail: email }, (tx) =>
      tx
        .select()
        .from(organizationInvitations)
        .where(
          and(
            eq(organizationInvitations.id, invitationId),
            eq(organizationInvitations.email, email),
          ),
        ),
    );
    return row ? toInvitation(row) : null;
  }

  async insert(invitation: Invitation): Promise<InvitationWriteResult> {
    try {
      await withTenantContext(
        this.db,
        { organizationId: invitation.organizationId },
        async (tx) => {
          await tx.insert(organizationInvitations).values(invitation.toState());
          await this.events.record(tx, [invitationSent(invitation.toState())]);
        },
      );
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === ORGANIZATIONS_CONSTRAINTS.uniquePendingInvitation) {
        return 'pending_exists';
      }
      throw error;
    }
  }

  async save(invitation: Invitation): Promise<void> {
    await withTenantContext(this.db, { organizationId: invitation.organizationId }, (tx) =>
      this.update(tx, invitation),
    );
  }

  accept(invitation: Invitation, membership: Membership): Promise<boolean> {
    return withTenantContext(this.db, { organizationId: invitation.organizationId }, async (tx) => {
      await this.update(tx, invitation);
      const inserted = await tx
        .insert(organizationMemberships)
        .values(membership.toState())
        .onConflictDoNothing()
        .returning({ id: organizationMemberships.id });
      if (inserted.length > 0) {
        await this.events.record(tx, [memberJoined(membership.toState(), 'invitation')]);
      }
      return inserted.length > 0;
    });
  }

  private update(tx: DatabaseTransaction, invitation: Invitation) {
    const {
      id,
      organizationId: _organizationId,
      createdAt: _createdAt,
      ...state
    } = invitation.toState();
    return tx.update(organizationInvitations).set(state).where(eq(organizationInvitations.id, id));
  }
}
