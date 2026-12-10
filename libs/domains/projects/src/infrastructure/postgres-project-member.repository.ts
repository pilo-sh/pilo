import { and, asc, eq, sql } from 'drizzle-orm';
import { type Database, Keyset, withTenantContext } from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import type { ProjectMemberRepository, RoleMemberCount } from '../application/projects.types.js';
import type { ProjectMember } from '../domain/project-member.js';
import type { Project } from '../domain/project.js';
import { toProjectMember } from './projects.mapping.js';
import { projectMembers } from './projects.schema.js';

// Called once the use case checked the person's rights on the project: queries run in the
// project's context.
export class PostgresProjectMemberRepository implements ProjectMemberRepository {
  // Oldest first, as `list`.
  private readonly byAge = new Keyset([
    { column: projectMembers.createdAt, kind: 'instant' },
    { column: projectMembers.id, kind: 'text' },
  ]);

  constructor(private readonly db: Database) {}

  countByRole(): Promise<RoleMemberCount[]> {
    return withTenantContext(this.db, { crossTenant: true }, (tx) =>
      tx
        .select({ roleId: projectMembers.roleId, members: sql<number>`count(*)::int` })
        .from(projectMembers)
        .groupBy(projectMembers.roleId),
    );
  }

  list(project: Project): Promise<ProjectMember[]> {
    return withTenantContext(this.db, { projectId: project.id }, async (tx) => {
      const rows = await tx
        .select()
        .from(projectMembers)
        .where(eq(projectMembers.projectId, project.id))
        .orderBy(asc(projectMembers.createdAt), asc(projectMembers.id));
      return rows.map(toProjectMember);
    });
  }

  listPage(project: Project, request: PageRequest): Promise<Positioned<ProjectMember>[]> {
    return withTenantContext(this.db, { projectId: project.id }, async (tx) => {
      const rows = await this.byAge.readTable(tx, request, {
        table: projectMembers,
        id: projectMembers.id,
        scope: eq(projectMembers.projectId, project.id),
      });
      return rows.map(({ item, key }) => ({ item: toProjectMember(item), key }));
    });
  }

  async findById(project: Project, memberId: string): Promise<ProjectMember | null> {
    const [row] = await withTenantContext(this.db, { projectId: project.id }, (tx) =>
      tx
        .select()
        .from(projectMembers)
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.id, memberId))),
    );
    return row ? toProjectMember(row) : null;
  }

  async insert(project: Project, member: ProjectMember): Promise<boolean> {
    const inserted = await withTenantContext(this.db, { projectId: project.id }, (tx) =>
      tx
        .insert(projectMembers)
        .values(member.toState())
        .onConflictDoNothing()
        .returning({ id: projectMembers.id }),
    );
    return inserted.length > 0;
  }

  async save(project: Project, member: ProjectMember): Promise<void> {
    const { id, roleId, updatedAt } = member.toState();
    await withTenantContext(this.db, { projectId: project.id }, (tx) =>
      tx
        .update(projectMembers)
        .set({ roleId, updatedAt })
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.id, id))),
    );
  }

  async delete(project: Project, memberId: string): Promise<void> {
    await withTenantContext(this.db, { projectId: project.id }, (tx) =>
      tx
        .delete(projectMembers)
        .where(and(eq(projectMembers.projectId, project.id), eq(projectMembers.id, memberId))),
    );
  }
}
