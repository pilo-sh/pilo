import { and, eq } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  Keyset,
  uniqueViolationConstraint,
  withTenantContext,
} from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import type { ProjectAccessRequestRepository, WriteResult } from '../application/projects.types.js';
import type { ProjectAccessRequest } from '../domain/project-access-request.js';
import type { ProjectMember } from '../domain/project-member.js';
import { PROJECTS_CONSTRAINTS } from './projects.constants.js';
import { toProjectAccessRequest } from './projects.mapping.js';
import { projectAccessRequests, projectMembers } from './projects.schema.js';

export class PostgresProjectAccessRequestRepository implements ProjectAccessRequestRepository {
  // Oldest first.
  private readonly byAge = new Keyset([
    { column: projectAccessRequests.createdAt, kind: 'instant' },
    { column: projectAccessRequests.id, kind: 'text' },
  ]);

  constructor(private readonly db: Database) {}

  async findById(projectId: string, requestId: string): Promise<ProjectAccessRequest | null> {
    const [row] = await withTenantContext(this.db, { projectId }, (tx) =>
      tx
        .select()
        .from(projectAccessRequests)
        .where(
          and(
            eq(projectAccessRequests.projectId, projectId),
            eq(projectAccessRequests.id, requestId),
          ),
        ),
    );
    return row ? toProjectAccessRequest(row) : null;
  }

  async findOwn(accountId: string, requestId: string): Promise<ProjectAccessRequest | null> {
    const [row] = await withTenantContext(this.db, { accountId }, (tx) =>
      tx
        .select()
        .from(projectAccessRequests)
        .where(
          and(
            eq(projectAccessRequests.accountId, accountId),
            eq(projectAccessRequests.id, requestId),
          ),
        ),
    );
    return row ? toProjectAccessRequest(row) : null;
  }

  async findPending(projectId: string, accountId: string): Promise<ProjectAccessRequest | null> {
    const [row] = await withTenantContext(this.db, { accountId }, (tx) =>
      tx
        .select()
        .from(projectAccessRequests)
        .where(
          and(
            eq(projectAccessRequests.projectId, projectId),
            eq(projectAccessRequests.accountId, accountId),
            eq(projectAccessRequests.status, 'pending'),
          ),
        ),
    );
    return row ? toProjectAccessRequest(row) : null;
  }

  listPendingPage(
    projectId: string,
    request: PageRequest,
  ): Promise<Positioned<ProjectAccessRequest>[]> {
    return withTenantContext(this.db, { projectId }, async (tx) => {
      const rows = await this.byAge.readTable(tx, request, {
        table: projectAccessRequests,
        id: projectAccessRequests.id,
        scope: and(
          eq(projectAccessRequests.projectId, projectId),
          eq(projectAccessRequests.status, 'pending'),
        ),
      });
      return rows.map(({ item, key }) => ({ item: toProjectAccessRequest(item), key }));
    });
  }

  async insert(request: ProjectAccessRequest): Promise<WriteResult> {
    try {
      await withTenantContext(this.db, { accountId: request.accountId }, (tx) =>
        tx.insert(projectAccessRequests).values(request.toState()),
      );
      return 'saved';
    } catch (error) {
      if (uniqueViolationConstraint(error) === PROJECTS_CONSTRAINTS.uniquePendingAccessRequest) {
        return 'pending_exists';
      }
      throw error;
    }
  }

  async save(request: ProjectAccessRequest): Promise<void> {
    await withTenantContext(
      this.db,
      { projectId: request.projectId, accountId: request.accountId },
      (tx) => this.update(tx, request),
    );
  }

  accept(request: ProjectAccessRequest, member: ProjectMember): Promise<boolean> {
    return withTenantContext(this.db, { projectId: request.projectId }, async (tx) => {
      await this.update(tx, request);
      const inserted = await tx
        .insert(projectMembers)
        .values(member.toState())
        .onConflictDoNothing()
        .returning({ id: projectMembers.id });
      return inserted.length > 0;
    });
  }

  private update(tx: DatabaseTransaction, request: ProjectAccessRequest) {
    const {
      id,
      projectId: _projectId,
      organizationId: _organizationId,
      accountId: _accountId,
      createdAt: _createdAt,
      ...state
    } = request.toState();
    return tx.update(projectAccessRequests).set(state).where(eq(projectAccessRequests.id, id));
  }
}
