import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo/rate-limit';
import { AcceptProjectAccessRequest } from './application/accept-project-access-request.js';
import { AcceptProjectInvitation } from './application/accept-project-invitation.js';
import { CountProjectMembersByRole } from './application/count-project-members-by-role.js';
import { CancelProjectAccessRequest } from './application/cancel-project-access-request.js';
import { DeclineProjectInvitation } from './application/decline-project-invitation.js';
import { InspectProjectInvitation } from './application/inspect-project-invitation.js';
import { InviteToProject } from './application/invite-to-project.js';
import { ListMyProjectInvitations } from './application/list-my-project-invitations.js';
import { ListProjectAccessRequests } from './application/list-project-access-requests.js';
import { ListProjectInvitations } from './application/list-project-invitations.js';
import { ProjectInvitationViews } from './application/project-invitation-views.js';
import { RefuseProjectAccessRequest } from './application/refuse-project-access-request.js';
import { RequestProjectAccess } from './application/request-project-access.js';
import { RevokeProjectInvitation } from './application/revoke-project-invitation.js';
import { AddProjectMember } from './application/add-project-member.js';
import { ChangeProjectMemberRole } from './application/change-project-member-role.js';
import { CreateProject } from './application/create-project.js';
import { DeleteProject } from './application/delete-project.js';
import { GetProjectSettings } from './application/get-project-settings.js';
import { ListAdminProjects } from './application/list-admin-projects.js';
import { GetProject } from './application/get-project.js';
import { ListProjectMembers } from './application/list-project-members.js';
import { ListProjects } from './application/list-projects.js';
import { ListSharedProjects } from './application/list-shared-projects.js';
import { PinProject } from './application/pin-project.js';
import { ReleaseAccountPins } from './application/release-account-pins.js';
import { ProjectAccess } from './application/project-access.js';
import { ProjectMemberViews } from './application/project-member-views.js';
import {
  ORGANIZATION_DIRECTORY,
  PROJECT_ACCESS_GRANTER,
  PROJECT_ACCESS_REQUEST_REPOSITORY,
  PROJECT_INVITATION_REPOSITORY,
  PROJECT_NOTIFIER,
  PROJECT_TOKEN_GENERATOR,
  PROJECT_ACCOUNT_DIRECTORY,
  PROJECT_MEMBER_REPOSITORY,
  PROJECT_PERSON_RESOLVER,
  PROJECT_PIN_REPOSITORY,
  PROJECT_REPOSITORY,
  PROJECT_SETTINGS_REPOSITORY,
} from './application/projects.constants.js';
import type {
  AccessGranter,
  AccountDirectory,
  OrganizationDirectory,
  PersonResolver,
  ProjectAccessRequestRepository,
  ProjectInvitationRepository,
  ProjectNotifier,
  TokenGenerator,
  ProjectMemberRepository,
  ProjectPinRepository,
  ProjectRepository,
  ProjectSettingsRepository,
} from './application/projects.types.js';
import { RemoveProjectMember } from './application/remove-project-member.js';
import { UnpinProject } from './application/unpin-project.js';
import { UpdateProjectSettings } from './application/update-project-settings.js';
import { UpdateProject } from './application/update-project.js';
import { CryptoTokenGenerator } from './infrastructure/crypto-token-generator.js';
import { PostgresProjectAccessRequestRepository } from './infrastructure/postgres-project-access-request.repository.js';
import { PostgresProjectInvitationRepository } from './infrastructure/postgres-project-invitation.repository.js';
import { PostgresProjectMemberRepository } from './infrastructure/postgres-project-member.repository.js';
import { PostgresProjectPinRepository } from './infrastructure/postgres-project-pin.repository.js';
import { PostgresProjectSettingsRepository } from './infrastructure/postgres-project-settings.repository.js';
import { PostgresProjectRepository } from './infrastructure/postgres-project.repository.js';
import { ProjectAccessController } from './presentation/http/project-access.controller.js';
import { ProjectInvitationsController } from './presentation/http/project-invitations.controller.js';
import { ProjectsAdminController } from './presentation/http/projects-admin.controller.js';
import { ProjectsController } from './presentation/http/projects.controller.js';
import { PROJECT_EVENT_WRITER } from './infrastructure/projects.constants.js';
import type { ProjectEventWriter } from './infrastructure/projects.types.js';

// Use cases stay framework-free: they are wired here with factories. PROJECT_PERSON_RESOLVER,
// PROJECT_ACCOUNT_DIRECTORY, PROJECT_ACCESS_GRANTER (identity), ORGANIZATION_DIRECTORY
// (organizations) and PROJECT_NOTIFIER (notifications) are provided by apps/api bridges.
@Global()
@Module({
  controllers: [
    ProjectsController,
    ProjectAccessController,
    ProjectInvitationsController,
    ProjectsAdminController,
  ],
  providers: [
    {
      provide: PROJECT_REPOSITORY,
      useFactory: (db: Database, events: ProjectEventWriter) =>
        new PostgresProjectRepository(db, events),
      inject: [DATABASE, PROJECT_EVENT_WRITER],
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
      provide: PROJECT_INVITATION_REPOSITORY,
      useFactory: (db: Database) => new PostgresProjectInvitationRepository(db),
      inject: [DATABASE],
    },
    {
      provide: PROJECT_ACCESS_REQUEST_REPOSITORY,
      useFactory: (db: Database) => new PostgresProjectAccessRequestRepository(db),
      inject: [DATABASE],
    },
    { provide: PROJECT_TOKEN_GENERATOR, useClass: CryptoTokenGenerator },
    {
      provide: ProjectInvitationViews,
      useFactory: (
        projects: ProjectRepository,
        organizations: OrganizationDirectory,
        accounts: AccountDirectory,
      ) => new ProjectInvitationViews(projects, organizations, accounts),
      inject: [PROJECT_REPOSITORY, ORGANIZATION_DIRECTORY, PROJECT_ACCOUNT_DIRECTORY],
    },
    {
      provide: InviteToProject,
      useFactory: (
        access: ProjectAccess,
        projects: ProjectRepository,
        invitations: ProjectInvitationRepository,
        organizations: OrganizationDirectory,
        settings: ProjectSettingsRepository,
        accounts: AccountDirectory,
        tokens: TokenGenerator,
        notifier: ProjectNotifier,
        rateLimiter: RateLimiter,
        views: ProjectInvitationViews,
      ) =>
        new InviteToProject({
          access,
          projects,
          invitations,
          organizations,
          settings,
          accounts,
          tokens,
          notifier,
          rateLimiter,
          views,
        }),
      inject: [
        ProjectAccess,
        PROJECT_REPOSITORY,
        PROJECT_INVITATION_REPOSITORY,
        ORGANIZATION_DIRECTORY,
        PROJECT_SETTINGS_REPOSITORY,
        PROJECT_ACCOUNT_DIRECTORY,
        PROJECT_TOKEN_GENERATOR,
        PROJECT_NOTIFIER,
        RATE_LIMITER,
        ProjectInvitationViews,
      ],
    },
    {
      provide: ListProjectInvitations,
      useFactory: (
        access: ProjectAccess,
        invitations: ProjectInvitationRepository,
        views: ProjectInvitationViews,
      ) => new ListProjectInvitations(access, invitations, views),
      inject: [ProjectAccess, PROJECT_INVITATION_REPOSITORY, ProjectInvitationViews],
    },
    {
      provide: RevokeProjectInvitation,
      useFactory: (access: ProjectAccess, invitations: ProjectInvitationRepository) =>
        new RevokeProjectInvitation(access, invitations),
      inject: [ProjectAccess, PROJECT_INVITATION_REPOSITORY],
    },
    {
      provide: InspectProjectInvitation,
      useFactory: (
        invitations: ProjectInvitationRepository,
        tokens: TokenGenerator,
        views: ProjectInvitationViews,
      ) => new InspectProjectInvitation(invitations, tokens, views),
      inject: [PROJECT_INVITATION_REPOSITORY, PROJECT_TOKEN_GENERATOR, ProjectInvitationViews],
    },
    {
      provide: AcceptProjectInvitation,
      useFactory: (
        access: ProjectAccess,
        invitations: ProjectInvitationRepository,
        tokens: TokenGenerator,
        settings: ProjectSettingsRepository,
        accessGranter: AccessGranter,
      ) => new AcceptProjectInvitation(access, invitations, tokens, settings, accessGranter),
      inject: [
        ProjectAccess,
        PROJECT_INVITATION_REPOSITORY,
        PROJECT_TOKEN_GENERATOR,
        PROJECT_SETTINGS_REPOSITORY,
        PROJECT_ACCESS_GRANTER,
      ],
    },
    {
      provide: DeclineProjectInvitation,
      useFactory: (
        access: ProjectAccess,
        invitations: ProjectInvitationRepository,
        tokens: TokenGenerator,
      ) => new DeclineProjectInvitation(access, invitations, tokens),
      inject: [ProjectAccess, PROJECT_INVITATION_REPOSITORY, PROJECT_TOKEN_GENERATOR],
    },
    {
      provide: ListMyProjectInvitations,
      useFactory: (
        access: ProjectAccess,
        invitations: ProjectInvitationRepository,
        views: ProjectInvitationViews,
      ) => new ListMyProjectInvitations(access, invitations, views),
      inject: [ProjectAccess, PROJECT_INVITATION_REPOSITORY, ProjectInvitationViews],
    },
    {
      provide: RequestProjectAccess,
      useFactory: (
        access: ProjectAccess,
        projects: ProjectRepository,
        members: ProjectMemberRepository,
        requests: ProjectAccessRequestRepository,
        organizations: OrganizationDirectory,
        settings: ProjectSettingsRepository,
        accounts: AccountDirectory,
        notifier: ProjectNotifier,
        rateLimiter: RateLimiter,
      ) =>
        new RequestProjectAccess({
          access,
          projects,
          members,
          requests,
          organizations,
          settings,
          accounts,
          notifier,
          rateLimiter,
        }),
      inject: [
        ProjectAccess,
        PROJECT_REPOSITORY,
        PROJECT_MEMBER_REPOSITORY,
        PROJECT_ACCESS_REQUEST_REPOSITORY,
        ORGANIZATION_DIRECTORY,
        PROJECT_SETTINGS_REPOSITORY,
        PROJECT_ACCOUNT_DIRECTORY,
        PROJECT_NOTIFIER,
        RATE_LIMITER,
      ],
    },
    {
      provide: ListProjectAccessRequests,
      useFactory: (
        access: ProjectAccess,
        requests: ProjectAccessRequestRepository,
        accounts: AccountDirectory,
      ) => new ListProjectAccessRequests(access, requests, accounts),
      inject: [ProjectAccess, PROJECT_ACCESS_REQUEST_REPOSITORY, PROJECT_ACCOUNT_DIRECTORY],
    },
    {
      provide: AcceptProjectAccessRequest,
      useFactory: (
        access: ProjectAccess,
        requests: ProjectAccessRequestRepository,
        organizations: OrganizationDirectory,
        accounts: AccountDirectory,
        notifier: ProjectNotifier,
      ) => new AcceptProjectAccessRequest(access, requests, organizations, accounts, notifier),
      inject: [
        ProjectAccess,
        PROJECT_ACCESS_REQUEST_REPOSITORY,
        ORGANIZATION_DIRECTORY,
        PROJECT_ACCOUNT_DIRECTORY,
        PROJECT_NOTIFIER,
      ],
    },
    {
      provide: RefuseProjectAccessRequest,
      useFactory: (
        access: ProjectAccess,
        requests: ProjectAccessRequestRepository,
        accounts: AccountDirectory,
        notifier: ProjectNotifier,
      ) => new RefuseProjectAccessRequest(access, requests, accounts, notifier),
      inject: [
        ProjectAccess,
        PROJECT_ACCESS_REQUEST_REPOSITORY,
        PROJECT_ACCOUNT_DIRECTORY,
        PROJECT_NOTIFIER,
      ],
    },
    {
      provide: CancelProjectAccessRequest,
      useFactory: (access: ProjectAccess, requests: ProjectAccessRequestRepository) =>
        new CancelProjectAccessRequest(access, requests),
      inject: [ProjectAccess, PROJECT_ACCESS_REQUEST_REPOSITORY],
    },
    {
      provide: ListAdminProjects,
      useFactory: (organizations: OrganizationDirectory, projects: ProjectRepository) =>
        new ListAdminProjects(organizations, projects),
      inject: [ORGANIZATION_DIRECTORY, PROJECT_REPOSITORY],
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
    {
      provide: ReleaseAccountPins,
      useFactory: (pins: ProjectPinRepository) => new ReleaseAccountPins(pins),
      inject: [PROJECT_PIN_REPOSITORY],
    },
    {
      provide: CountProjectMembersByRole,
      useFactory: (members: ProjectMemberRepository) => new CountProjectMembersByRole(members),
      inject: [PROJECT_MEMBER_REPOSITORY],
    },
  ],
  // For the apps/api bridges: the admin's member count per project role (organizations domain),
  // and what an account being deleted leaves here (identity domain).
  exports: [CountProjectMembersByRole, ReleaseAccountPins],
})
export class ProjectsModule {}
