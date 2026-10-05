import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { AddProjectMember } from './application/add-project-member.js';
import { ChangeProjectMemberRole } from './application/change-project-member-role.js';
import { CreateProject } from './application/create-project.js';
import { DeleteProject } from './application/delete-project.js';
import { GetProjectSettings } from './application/get-project-settings.js';
import { GetProject } from './application/get-project.js';
import { ListProjectMembers } from './application/list-project-members.js';
import { ListProjects } from './application/list-projects.js';
import { ListSharedProjects } from './application/list-shared-projects.js';
import { PinProject } from './application/pin-project.js';
import { ProjectAccess } from './application/project-access.js';
import { ProjectMemberViews } from './application/project-member-views.js';
import {
  ORGANIZATION_DIRECTORY,
  PROJECT_ACCOUNT_DIRECTORY,
  PROJECT_MEMBER_REPOSITORY,
  PROJECT_PERSON_RESOLVER,
  PROJECT_PIN_REPOSITORY,
  PROJECT_REPOSITORY,
  PROJECT_SETTINGS_REPOSITORY,
} from './application/projects.constants.js';
import type {
  AccountDirectory,
  OrganizationDirectory,
  PersonResolver,
  ProjectMemberRepository,
  ProjectPinRepository,
  ProjectRepository,
  ProjectSettingsRepository,
} from './application/projects.types.js';
import { RemoveProjectMember } from './application/remove-project-member.js';
import { UnpinProject } from './application/unpin-project.js';
import { UpdateProjectSettings } from './application/update-project-settings.js';
import { UpdateProject } from './application/update-project.js';
import { PostgresProjectMemberRepository } from './infrastructure/postgres-project-member.repository.js';
import { PostgresProjectPinRepository } from './infrastructure/postgres-project-pin.repository.js';
import { PostgresProjectSettingsRepository } from './infrastructure/postgres-project-settings.repository.js';
import { PostgresProjectRepository } from './infrastructure/postgres-project.repository.js';
import { ProjectsAdminController } from './presentation/http/projects-admin.controller.js';
import { ProjectsController } from './presentation/http/projects.controller.js';

// Use cases stay framework-free: they are wired here with factories. PROJECT_PERSON_RESOLVER,
// PROJECT_ACCOUNT_DIRECTORY (identity) and ORGANIZATION_DIRECTORY (organizations) are provided
// by apps/api bridges.
@Module({
  controllers: [ProjectsController, ProjectsAdminController],
  providers: [
    {
      provide: PROJECT_REPOSITORY,
      useFactory: (db: Database) => new PostgresProjectRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PROJECT_MEMBER_REPOSITORY,
      useFactory: (db: Database) => new PostgresProjectMemberRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PROJECT_PIN_REPOSITORY,
      useFactory: (db: Database) => new PostgresProjectPinRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PROJECT_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresProjectSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: ProjectAccess,
      useFactory: (
        persons: PersonResolver,
        projects: ProjectRepository,
        organizations: OrganizationDirectory,
      ) => new ProjectAccess(persons, projects, organizations),
      inject: [PROJECT_PERSON_RESOLVER, PROJECT_REPOSITORY, ORGANIZATION_DIRECTORY],
    },
    {
      provide: ProjectMemberViews,
      useFactory: (organizations: OrganizationDirectory, accounts: AccountDirectory) =>
        new ProjectMemberViews(organizations, accounts),
      inject: [ORGANIZATION_DIRECTORY, PROJECT_ACCOUNT_DIRECTORY],
    },
    {
      provide: ListProjects,
      useFactory: (access: ProjectAccess, projects: ProjectRepository) =>
        new ListProjects(access, projects),
      inject: [ProjectAccess, PROJECT_REPOSITORY],
    },
    {
      provide: ListSharedProjects,
      useFactory: (
        access: ProjectAccess,
        projects: ProjectRepository,
        organizations: OrganizationDirectory,
      ) => new ListSharedProjects(access, projects, organizations),
      inject: [ProjectAccess, PROJECT_REPOSITORY, ORGANIZATION_DIRECTORY],
    },
    {
      provide: CreateProject,
      useFactory: (
        access: ProjectAccess,
        projects: ProjectRepository,
        settings: ProjectSettingsRepository,
        organizations: OrganizationDirectory,
      ) => new CreateProject(access, projects, settings, organizations),
      inject: [
        ProjectAccess,
        PROJECT_REPOSITORY,
        PROJECT_SETTINGS_REPOSITORY,
        ORGANIZATION_DIRECTORY,
      ],
    },
    {
      provide: GetProject,
      useFactory: (access: ProjectAccess) => new GetProject(access),
      inject: [ProjectAccess],
    },
    {
      provide: UpdateProject,
      useFactory: (access: ProjectAccess, projects: ProjectRepository) =>
        new UpdateProject(access, projects),
      inject: [ProjectAccess, PROJECT_REPOSITORY],
    },
    {
      provide: DeleteProject,
      useFactory: (access: ProjectAccess, projects: ProjectRepository) =>
        new DeleteProject(access, projects),
      inject: [ProjectAccess, PROJECT_REPOSITORY],
    },
    {
      provide: PinProject,
      useFactory: (access: ProjectAccess, pins: ProjectPinRepository) =>
        new PinProject(access, pins),
      inject: [ProjectAccess, PROJECT_PIN_REPOSITORY],
    },
    {
      provide: UnpinProject,
      useFactory: (access: ProjectAccess, pins: ProjectPinRepository) =>
        new UnpinProject(access, pins),
      inject: [ProjectAccess, PROJECT_PIN_REPOSITORY],
    },
    {
      provide: ListProjectMembers,
      useFactory: (
        access: ProjectAccess,
        members: ProjectMemberRepository,
        views: ProjectMemberViews,
      ) => new ListProjectMembers(access, members, views),
      inject: [ProjectAccess, PROJECT_MEMBER_REPOSITORY, ProjectMemberViews],
    },
    {
      provide: AddProjectMember,
      useFactory: (
        access: ProjectAccess,
        members: ProjectMemberRepository,
        organizations: OrganizationDirectory,
        views: ProjectMemberViews,
      ) => new AddProjectMember(access, members, organizations, views),
      inject: [
        ProjectAccess,
        PROJECT_MEMBER_REPOSITORY,
        ORGANIZATION_DIRECTORY,
        ProjectMemberViews,
      ],
    },
    {
      provide: ChangeProjectMemberRole,
      useFactory: (
        access: ProjectAccess,
        members: ProjectMemberRepository,
        organizations: OrganizationDirectory,
        views: ProjectMemberViews,
      ) => new ChangeProjectMemberRole(access, members, organizations, views),
      inject: [
        ProjectAccess,
        PROJECT_MEMBER_REPOSITORY,
        ORGANIZATION_DIRECTORY,
        ProjectMemberViews,
      ],
    },
    {
      provide: RemoveProjectMember,
      useFactory: (access: ProjectAccess, members: ProjectMemberRepository) =>
        new RemoveProjectMember(access, members),
      inject: [ProjectAccess, PROJECT_MEMBER_REPOSITORY],
    },
    {
      provide: GetProjectSettings,
      useFactory: (settings: ProjectSettingsRepository) => new GetProjectSettings(settings),
      inject: [PROJECT_SETTINGS_REPOSITORY],
    },
    {
      provide: UpdateProjectSettings,
      useFactory: (settings: ProjectSettingsRepository) => new UpdateProjectSettings(settings),
      inject: [PROJECT_SETTINGS_REPOSITORY],
    },
  ],
})
export class ProjectsModule {}
