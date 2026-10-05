import { and, asc, eq } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  uniqueViolationConstraint,
  withTenantContext,
} from '@pilo-platform/database';
import type { ProjectInvitationRepository, WriteResult } from '../application/projects.types.js';
import type { ProjectInvitation } from '../domain/project-invitation.js';
import type { ProjectMember } from '../domain/project-member.js';
import { PROJECTS_CONSTRAINTS } from './projects.constants.js';
import { toProjectInvitation } from './projects.mapping.js';
import { projectInvitations, projectMembers } from './projects.schema.js';

export class PostgresProjectInvitationRepository implements ProjectInvitationRepository {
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

  async listPending(projectId: string): Promise<ProjectInvitation[]> {
    const rows = await withTenantContext(this.db, { projectId }, (tx) =>
      tx
        .select()
        .from(projectInvitations)
        .where(
          and(
            eq(projectInvitations.projectId, projectId),
            eq(projectInvitations.status, 'pending'),
          ),
        )
        .orderBy(asc(projectInvitations.createdAt), asc(projectInvitations.id)),
    );
    return rows.map(toProjectInvitation);
  }

  async findByTokenHash(tokenHash: string): Promise<ProjectInvitation | null> {
    const [row] = await withTenantContext(this.db, { tokenHash }, (tx) =>
      tx.select().from(projectInvitations).where(eq(projectInvitations.tokenHash, tokenHash)),
    );
    return row ? toProjectInvitation(row) : null;
  }

  async listPendingForEmail(email: string): Promise<ProjectInvitation[]> {
    const rows = await withTenantContext(this.db, { accountEmail: email }, (tx) =>
      tx
        .select()
        .from(projectInvitations)
        .where(and(eq(projectInvitations.email, email), eq(projectInvitations.status, 'pending')))
        .orderBy(asc(projectInvitations.createdAt), asc(projectInvitations.id)),
    );
    return rows.map(toProjectInvitation);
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
