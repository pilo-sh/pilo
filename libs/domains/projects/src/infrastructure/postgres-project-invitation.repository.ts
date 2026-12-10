import { and, eq, gt } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  Keyset,
  uniqueViolationConstraint,
  withTenantContext,
} from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import type { ProjectInvitationRepository, WriteResult } from '../application/projects.types.js';
import type { ProjectInvitation } from '../domain/project-invitation.js';
import type { ProjectMember } from '../domain/project-member.js';
import { PROJECTS_CONSTRAINTS } from './projects.constants.js';
import { toProjectInvitation } from './projects.mapping.js';
import { projectInvitations, projectMembers } from './projects.schema.js';

export class PostgresProjectInvitationRepository implements ProjectInvitationRepository {
  // Oldest first.
  private readonly byAge = new Keyset([
    { column: projectInvitations.createdAt, kind: 'instant' },
    { column: projectInvitations.id, kind: 'text' },
  ]);

  constructor(private readonly db: Database) {}

  async findById(projectId: string, invitationId: string): Promise<ProjectInvitation | null> {
    const [row] = await withTenantContext(this.db, { projectId }, (tx) =>
      tx
        .select()
        .from(projectInvitations)
        .where(
          and(eq(projectInvitations.projectId, projectId), eq(projectInvitations.id, invitationId)),
        ),
    );
    return row ? toProjectInvitation(row) : null;
  }

  async findPendingByEmail(projectId: string, email: string): Promise<ProjectInvitation | null> {
    const [row] = await withTenantContext(this.db, { projectId }, (tx) =>
      tx
        .select()
        .from(projectInvitations)
        .where(
          and(
            eq(projectInvitations.projectId, projectId),
            eq(projectInvitations.email, email),
            eq(projectInvitations.status, 'pending'),
          ),
        ),
    );
    return row ? toProjectInvitation(row) : null;
  }

  listPendingPage(
    projectId: string,
    request: PageRequest,
  ): Promise<Positioned<ProjectInvitation>[]> {
    return withTenantContext(this.db, { projectId }, async (tx) => {
      const rows = await this.byAge.readTable(tx, request, {
        table: projectInvitations,
        id: projectInvitations.id,
        scope: and(
          eq(projectInvitations.projectId, projectId),
          eq(projectInvitations.status, 'pending'),
        ),
      });
      return rows.map(({ item, key }) => ({ item: toProjectInvitation(item), key }));
    });
  }

  async findByTokenHash(tokenHash: string): Promise<ProjectInvitation | null> {
    const [row] = await withTenantContext(this.db, { tokenHash }, (tx) =>
      tx.select().from(projectInvitations).where(eq(projectInvitations.tokenHash, tokenHash)),
    );
    return row ? toProjectInvitation(row) : null;
  }

  listWaitingPageForEmail(
    email: string,
    now: Date,
    request: PageRequest,
  ): Promise<Positioned<ProjectInvitation>[]> {
    return withTenantContext(this.db, { accountEmail: email }, async (tx) => {
      const rows = await this.byAge.readTable(tx, request, {
        table: projectInvitations,
        id: projectInvitations.id,
        scope: and(
          eq(projectInvitations.email, email),
          eq(projectInvitations.status, 'pending'),
          // Not expired: what `ProjectInvitation.statusAt` reports as pending.
          gt(projectInvitations.expiresAt, now),
        ),
      });
      return rows.map(({ item, key }) => ({ item: toProjectInvitation(item), key }));
    });
  }

  async insert(invitation: ProjectInvitation): Promise<WriteResult> {
    try {
      await withTenantContext(this.db, { projectId: invitation.projectId }, (tx) =>
        tx.insert(projectInvitations).values(invitation.toState()),
      );
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === PROJECTS_CONSTRAINTS.uniquePendingInvitation) {
        return 'pending_exists';
      }
      throw error;
    }
  }

  async save(invitation: ProjectInvitation): Promise<void> {
    await withTenantContext(this.db, { projectId: invitation.projectId }, (tx) =>
      this.update(tx, invitation),
    );
  }

  accept(invitation: ProjectInvitation, member: ProjectMember): Promise<boolean> {
    return withTenantContext(this.db, { projectId: invitation.projectId }, async (tx) => {
      await this.update(tx, invitation);
      const inserted = await tx
        .insert(projectMembers)
        .values(member.toState())
        .onConflictDoNothing()
        .returning({ id: projectMembers.id });
      return inserted.length > 0;
    });
  }

  private update(tx: DatabaseTransaction, invitation: ProjectInvitation) {
    const {
      id,
      projectId: _projectId,
      organizationId: _organizationId,
      createdAt: _createdAt,
      ...state
    } = invitation.toState();
    return tx.update(projectInvitations).set(state).where(eq(projectInvitations.id, id));
  }
}
