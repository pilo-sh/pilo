import { and, asc, desc, eq, gt, isNull, type SQL } from 'drizzle-orm';
import {
  type Database,
  type DatabaseTransaction,
  type TenantContext,
  withTenantContext,
} from '@pilo/database';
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
  constructor(
    private readonly db: Database,
    private readonly events: ProjectEventWriter,
  ) {}

  async findEntry(projectId: string, accountId: string): Promise<ProjectEntry | null> {
    const [entry] = await this.entries(
      { projectId, accountId },
      accountId,
      eq(projects.id, projectId),
    );
    return entry ?? null;
  }

  listForOrganization(organizationId: string, accountId: string): Promise<ProjectEntry[]> {
    return this.entries(
      { organizationId, accountId },
      accountId,
      eq(projects.organizationId, organizationId),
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

  async listForMember(accountId: string): Promise<ProjectEntry[]> {
    const entries = await this.entries(
      { accountId },
      accountId,
      eq(projectMembers.accountId, accountId),
    );
    return entries.filter((entry) => entry.membership !== null);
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

  // Projects (not deleted) with the account's own membership and pin, most recent first.
  private entries(context: TenantContext, accountId: string, filter: SQL): Promise<ProjectEntry[]> {
    return withTenantContext(this.db, context, async (tx: DatabaseTransaction) => {
      const rows = await tx
        .select({ project: projects, membership: projectMembers, pinnedAt: projectPins.createdAt })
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
        .orderBy(desc(projects.updatedAt), desc(projects.id));
      return rows.map((row) => ({
        project: toProject(row.project),
        membership: row.membership ? toProjectMember(row.membership) : null,
        pinned: row.pinnedAt !== null,
      }));
    });
  }
}
