import { and, asc, eq, gt, isNotNull, isNull, or, type SQL } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  Keyset,
  type TenantContext,
  withTenantContext,
} from '@pilo/database';
import type { PageRequest, Positioned } from '@pilo/pagination';
import type {
  ProjectEntry,
  ProjectPageCriteria,
  ProjectRepository,
} from '../application/projects.types.js';
import type { ProjectMember } from '../domain/project-member.js';
import type { Project } from '../domain/project.js';
import type { ProjectState } from '../domain/projects.types.js';
import { toProject, toProjectMember } from './projects.mapping.js';
import type { ProjectEvent, ProjectEventWriter } from './projects.types.js';
import { projectMembers, projectPins, projects } from './projects.schema.js';

function projectEvent(type: ProjectEvent['type'], project: ProjectState): ProjectEvent {
  return {
    type,
    data: {
      organizationId: project.organizationId,
      projectId: project.id,
      ...(type === 'project.created'
        ? { createdBy: project.createdBy }
        : { deletedBy: project.deletedBy }),
    },
    occurredAt:
      type === 'project.created' ? project.createdAt : (project.deletedAt ?? project.updatedAt),
  };
}

export class PostgresProjectRepository implements ProjectRepository {
  // Most recently changed first.
  private readonly byChange = new Keyset(
    [
      { column: projects.updatedAt, kind: 'instant' },
      { column: projects.id, kind: 'text' },
    ],
    'desc',
  );

  constructor(
    private readonly db: Database,
    private readonly events: ProjectEventWriter,
  ) {}

  async findEntry(projectId: string, accountId: string): Promise<ProjectEntry | null> {
    const [entry] = await withTenantContext(this.db, { projectId, accountId }, (tx) =>
      this.entries(tx, accountId, eq(projects.id, projectId), { limit: 1 }),
    );
    return entry?.item ?? null;
  }

  listPageForOrganization(
    organizationId: string,
    accountId: string,
    scope: { restricted: boolean },
    request: PageRequest,
  ): Promise<Positioned<ProjectEntry>[]> {
    return this.page(
      { organizationId, accountId },
      accountId,
      and(
        eq(projects.organizationId, organizationId),
        scope.restricted
          ? undefined
          : or(eq(projects.visibility, 'organization'), isNotNull(projectMembers.id)),
      ),
      request,
    );
  }

  listPageForMember(
    accountId: string,
    scope: { organizationId?: string },
    request: PageRequest,
  ): Promise<Positioned<ProjectEntry>[]> {
    return this.page(
      { accountId },
      accountId,
      and(
        eq(projectMembers.accountId, accountId),
        scope.organizationId === undefined
          ? undefined
          : eq(projects.organizationId, scope.organizationId),
      ),
      request,
    );
  }

  pageForOrganization(organizationId: string, criteria: ProjectPageCriteria): Promise<Project[]> {
    return withTenantContext(this.db, { organizationId }, async (tx) => {
      const rows = await tx
        .select()
        .from(projects)
        .where(
          and(
            eq(projects.organizationId, organizationId),
            isNull(projects.deletedAt),
            criteria.after === undefined ? undefined : gt(projects.id, criteria.after),
          ),
        )
        .orderBy(asc(projects.id))
        .limit(criteria.limit);
      return rows.map(toProject);
    });
  }

  async findById(projectId: string): Promise<Project | null> {
    const [row] = await withTenantContext(this.db, { projectId }, (tx) =>
      tx
        .select()
        .from(projects)
        .where(and(eq(projects.id, projectId), isNull(projects.deletedAt))),
    );
    return row ? toProject(row) : null;
  }

  async create(project: Project, creator: ProjectMember): Promise<void> {
    await withTenantContext(
      this.db,
      { organizationId: project.organizationId, projectId: project.id },
      async (tx) => {
        await tx.insert(projects).values(project.toState());
        await tx.insert(projectMembers).values(creator.toState());
        await this.events.record(tx, [projectEvent('project.created', project.toState())]);
      },
    );
  }

  async save(project: Project): Promise<void> {
    const {
      id,
      organizationId: _organizationId,
      createdAt: _createdAt,
      ...state
    } = project.toState();
    await withTenantContext(
      this.db,
      { organizationId: project.organizationId, projectId: id },
      async (tx) => {
        const [before] = await tx
          .select({ deletedAt: projects.deletedAt })
          .from(projects)
          .where(eq(projects.id, id));
        await tx.update(projects).set(state).where(eq(projects.id, id));
        if (before && before.deletedAt === null && state.deletedAt !== null) {
          await this.events.record(tx, [projectEvent('project.deleted', project.toState())]);
        }
      },
    );
  }

  private page(
    context: TenantContext,
    accountId: string,
    filter: SQL | undefined,
    request: PageRequest,
  ): Promise<Positioned<ProjectEntry>[]> {
    return withTenantContext(this.db, context, async (tx) => {
      const rows = await this.byChange.read(request, {
        locate: async (id) => {
          const [found] = await this.entries(tx, accountId, and(filter, eq(projects.id, id)), {
            limit: 1,
          });
          return found?.position;
        },
        rows: ({ after, limit, offset }) =>
          this.entries(tx, accountId, and(filter, after), { limit, offset }),
      });
      return rows.map(({ item, key }) => ({ item: item.item, key }));
    });
  }

  // Projects (not deleted) with the account's own membership and pin, most recently changed
  // first, each with its place in that order.
  private async entries(
    tx: DatabaseTransaction,
    accountId: string,
    filter: SQL | undefined,
    window: { limit: number; offset?: number },
  ): Promise<{ item: ProjectEntry; position: string }[]> {
    const rows = await tx
      .select({
        project: projects,
        membership: projectMembers,
        pinnedAt: projectPins.createdAt,
        position: this.byChange.position,
      })
      .from(projects)
      .leftJoin(
        projectMembers,
        and(eq(projectMembers.projectId, projects.id), eq(projectMembers.accountId, accountId)),
      )
      .leftJoin(
        projectPins,
        and(eq(projectPins.projectId, projects.id), eq(projectPins.accountId, accountId)),
      )
      .where(and(filter, isNull(projects.deletedAt)))
      .orderBy(...this.byChange.orderBy)
      .limit(window.limit)
      .offset(window.offset ?? 0);
    return rows.map((row) => ({
      item: {
        project: toProject(row.project),
        membership: row.membership ? toProjectMember(row.membership) : null,
        pinned: row.pinnedAt !== null,
      },
      position: row.position,
    }));
  }
}
