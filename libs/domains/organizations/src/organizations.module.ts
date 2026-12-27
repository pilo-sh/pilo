import { AdminMembers } from './application/admin-members.js';
import { Global, Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo/database';
import { RATE_LIMITER, type RateLimiter } from '@pilo/rate-limit';
import { CancelAccessRequest } from './application/cancel-access-request.js';
import { DecideAccessRequest } from './application/decide-access-request.js';
import { InspectInvitation } from './application/inspect-invitation.js';
import { InvitationViews } from './application/invitation-views.js';
import { InviteMember } from './application/invite-member.js';
import { ListAccessRequests } from './application/list-access-requests.js';
import { ListInvitations } from './application/list-invitations.js';
import { ListMyInvitations } from './application/list-my-invitations.js';
import { RequestAccess } from './application/request-access.js';
import {
  AcceptInvitation,
  AcceptInvitationById,
  DeclineInvitation,
} from './application/respond-to-invitation.js';
import { RevokeInvitation } from './application/revoke-invitation.js';
import { ChangeMemberRole } from './application/change-member-role.js';
import { CreateOrganization } from './application/create-organization.js';
import { CreateRole } from './application/create-role.js';
import { AdminDeleteOrganization, DeleteOrganization } from './application/delete-organization.js';
import { DeleteRole } from './application/delete-role.js';
import { GetOrganization } from './application/get-organization.js';
import { GetOrganizationSettings } from './application/get-organization-settings.js';
import { ListMembers } from './application/list-members.js';
import { ListMyOrganizations } from './application/list-my-organizations.js';
import { ListOrganizationRoles } from './application/list-organization-roles.js';
import { ListOrganizations } from './application/list-organizations.js';
import { GetAdminOrganization } from './application/get-admin-organization.js';
import { ListOrganizationActivity } from './application/list-organization-activity.js';
import { ListAdminMembers } from './application/list-admin-members.js';
import { ListAccountOrganizations } from './application/list-account-organizations.js';
import { ReadOrganizationDirectory } from './application/read-organization-directory.js';
import { ReleaseAccount } from './application/release-account.js';
import { ListAdminRoles } from './application/list-admin-roles.js';
import { ListRoles } from './application/list-roles.js';
import { RemoveMember } from './application/remove-member.js';
import { AdminUpdateOrganization, RenameOrganization } from './application/rename-organization.js';
import { OrganizationLogos } from './application/organization-logos.js';
import {
  AdminChangeOrganizationLogo,
  ChangeOrganizationLogo,
} from './application/change-organization-logo.js';
import { ConvertOrganizationToTeam } from './application/convert-organization-to-team.js';
import { UpdateOrganizationSettings } from './application/update-organization-settings.js';
import { UpdateRole } from './application/update-role.js';
import { GetOrganizationMembers } from './application/get-organization-members.js';
import { GetOrganizationMembership } from './application/get-organization-membership.js';
import { ListPermissions } from './application/list-permissions.js';
import { OrganizationAccess } from './application/organization-access.js';
import {
  ACCESS_GRANTER,
  ACCESS_REQUEST_REPOSITORY,
  ORGANIZATION_ACTIVITY_REPOSITORY,
  ACCOUNT_DIRECTORY,
  ORGANIZATION_COMMERCE_DIRECTORY,
  PROJECT_ROLE_MEMBERS,
  INVITATION_REPOSITORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_NOTIFIER,
  ORGANIZATION_REPOSITORY,
  ORGANIZATION_LOGO_STORE,
  ORGANIZATION_SETTINGS_REPOSITORY,
  PERSON_RESOLVER,
  ROLE_REPOSITORY,
  TOKEN_GENERATOR,
} from './application/organizations.constants.js';
import type {
  AccessGranter,
  AccessRequestRepository,
  AccountDirectory,
  CommerceDirectory,
  InvitationRepository,
  MembershipRepository,
  OrganizationActivityRepository,
  OrganizationNotifier,
  OrganizationLogoStore,
  OrganizationRepository,
  OrganizationSettingsRepository,
  PersonResolver,
  ProjectRoleMembers,
  RoleRepository,
  TokenGenerator,
} from './application/organizations.types.js';
import { CryptoTokenGenerator } from './infrastructure/crypto-token-generator.js';
import { ORGANIZATION_EVENT_WRITER } from './infrastructure/organizations.constants.js';
import type { OrganizationEventWriter } from './infrastructure/organizations.types.js';
import { PostgresAccessRequestRepository } from './infrastructure/postgres-access-request.repository.js';
import { PostgresInvitationRepository } from './infrastructure/postgres-invitation.repository.js';
import { PostgresMembershipRepository } from './infrastructure/postgres-membership.repository.js';
import { PostgresOrganizationActivityRepository } from './infrastructure/postgres-organization-activity.repository.js';
import { PostgresOrganizationSettingsRepository } from './infrastructure/postgres-organization-settings.repository.js';
import { OrganizationLogosController } from './presentation/http/organization-logos.controller.js';
import { PostgresOrganizationRepository } from './infrastructure/postgres-organization.repository.js';
import { PostgresOrganizationLogoStore } from './infrastructure/postgres-organization-logo.store.js';
import { PostgresRoleRepository } from './infrastructure/postgres-role.repository.js';
import { InvitationsController } from './presentation/http/invitations.controller.js';
import { OrganizationAccessController } from './presentation/http/organization-access.controller.js';
import { OrganizationsAdminController } from './presentation/http/organizations-admin.controller.js';
import { OrganizationsController } from './presentation/http/organizations.controller.js';
import { OrganizationsDirectoryController } from './presentation/http/organizations-directory.controller.js';

// Global, so that the apps/api bridges (also global) can use the exported use cases.
// Use cases stay framework-free: they are wired here with factories. PERSON_RESOLVER,
// ACCOUNT_DIRECTORY, ACCESS_GRANTER (identity), ORGANIZATION_NOTIFIER (notifications) and
// ORGANIZATION_EVENT_WRITER (webhooks) are provided by apps/api bridges.
@Global()
@Module({
  controllers: [
    OrganizationsController,
    OrganizationAccessController,
    InvitationsController,
    OrganizationsAdminController,
    OrganizationsDirectoryController,
    OrganizationLogosController,
  ],
  providers: [
    {
      provide: ORGANIZATION_REPOSITORY,
      useFactory: (db: Database, events: OrganizationEventWriter) =>
        new PostgresOrganizationRepository(db, events),
      inject: [DATABASE, ORGANIZATION_EVENT_WRITER],
    },
    {
      provide: ORGANIZATION_LOGO_STORE,
      useFactory: (db: Database) => new PostgresOrganizationLogoStore(db),
      inject: [DATABASE],
    },
    {
      provide: MEMBERSHIP_REPOSITORY,
      useFactory: (db: Database, events: OrganizationEventWriter) =>
        new PostgresMembershipRepository(db, events),
      inject: [DATABASE, ORGANIZATION_EVENT_WRITER],
    },
    {
      provide: ROLE_REPOSITORY,
      useFactory: (db: Database) => new PostgresRoleRepository(db),
      inject: [DATABASE],
    },
    {
      provide: ORGANIZATION_SETTINGS_REPOSITORY,
      useFactory: (db: Database) => new PostgresOrganizationSettingsRepository(db),
      inject: [DATABASE],
    },
    {
      provide: OrganizationAccess,
      useFactory: (
        personResolver: PersonResolver,
        organizationRepository: OrganizationRepository,
      ) => new OrganizationAccess(personResolver, organizationRepository),
      inject: [PERSON_RESOLVER, ORGANIZATION_REPOSITORY],
    },
    {
      provide: INVITATION_REPOSITORY,
      useFactory: (db: Database, events: OrganizationEventWriter) =>
        new PostgresInvitationRepository(db, events),
      inject: [DATABASE, ORGANIZATION_EVENT_WRITER],
    },
    {
      provide: ACCESS_REQUEST_REPOSITORY,
      useFactory: (db: Database, events: OrganizationEventWriter) =>
        new PostgresAccessRequestRepository(db, events),
      inject: [DATABASE, ORGANIZATION_EVENT_WRITER],
    },
    { provide: TOKEN_GENERATOR, useClass: CryptoTokenGenerator },
    {
      provide: InvitationViews,
      useFactory: (
        organizationRepository: OrganizationRepository,
        roleRepository: RoleRepository,
        accountDirectory: AccountDirectory,
      ) => new InvitationViews(organizationRepository, roleRepository, accountDirectory),
      inject: [ORGANIZATION_REPOSITORY, ROLE_REPOSITORY, ACCOUNT_DIRECTORY],
    },
    {
      provide: InviteMember,
      useFactory: (
        access: OrganizationAccess,
        invitations: InvitationRepository,
        memberships: MembershipRepository,
        roles: RoleRepository,
        settings: OrganizationSettingsRepository,
        accounts: AccountDirectory,
        tokens: TokenGenerator,
        notifier: OrganizationNotifier,
        rateLimiter: RateLimiter,
        views: InvitationViews,
      ) =>
        new InviteMember({
          access,
          invitations,
          memberships,
          roles,
          settings,
          accounts,
          tokens,
          notifier,
          rateLimiter,
          views,
        }),
      inject: [
        OrganizationAccess,
        INVITATION_REPOSITORY,
        MEMBERSHIP_REPOSITORY,
        ROLE_REPOSITORY,
        ORGANIZATION_SETTINGS_REPOSITORY,
        ACCOUNT_DIRECTORY,
        TOKEN_GENERATOR,
        ORGANIZATION_NOTIFIER,
        RATE_LIMITER,
        InvitationViews,
      ],
    },
    {
      provide: ListInvitations,
      useFactory: (
        access: OrganizationAccess,
        invitations: InvitationRepository,
        views: InvitationViews,
      ) => new ListInvitations(access, invitations, views),
      inject: [OrganizationAccess, INVITATION_REPOSITORY, InvitationViews],
    },
    {
      provide: RevokeInvitation,
      useFactory: (access: OrganizationAccess, invitations: InvitationRepository) =>
        new RevokeInvitation(access, invitations),
      inject: [OrganizationAccess, INVITATION_REPOSITORY],
    },
    {
      provide: InspectInvitation,
      useFactory: (
        invitations: InvitationRepository,
        tokens: TokenGenerator,
        views: InvitationViews,
      ) => new InspectInvitation(invitations, tokens, views),
      inject: [INVITATION_REPOSITORY, TOKEN_GENERATOR, InvitationViews],
    },
    {
      provide: AcceptInvitation,
      useFactory: (
        access: OrganizationAccess,
        invitations: InvitationRepository,
        tokens: TokenGenerator,
        organizations: OrganizationRepository,
        settings: OrganizationSettingsRepository,
        accessGranter: AccessGranter,
      ) =>
        new AcceptInvitation(access, invitations, tokens, organizations, settings, accessGranter),
      inject: [
        OrganizationAccess,
        INVITATION_REPOSITORY,
        TOKEN_GENERATOR,
        ORGANIZATION_REPOSITORY,
        ORGANIZATION_SETTINGS_REPOSITORY,
        ACCESS_GRANTER,
      ],
    },
    {
      provide: AcceptInvitationById,
      useFactory: (
        access: OrganizationAccess,
        invitations: InvitationRepository,
        organizations: OrganizationRepository,
        settings: OrganizationSettingsRepository,
        accessGranter: AccessGranter,
      ) => new AcceptInvitationById(access, invitations, organizations, settings, accessGranter),
      inject: [
        OrganizationAccess,
        INVITATION_REPOSITORY,
        ORGANIZATION_REPOSITORY,
        ORGANIZATION_SETTINGS_REPOSITORY,
        ACCESS_GRANTER,
      ],
    },
    {
      provide: DeclineInvitation,
      useFactory: (
        access: OrganizationAccess,
        invitations: InvitationRepository,
        tokens: TokenGenerator,
      ) => new DeclineInvitation(access, invitations, tokens),
      inject: [OrganizationAccess, INVITATION_REPOSITORY, TOKEN_GENERATOR],
    },
    {
      provide: ListMyInvitations,
      useFactory: (
        access: OrganizationAccess,
        invitations: InvitationRepository,
        views: InvitationViews,
      ) => new ListMyInvitations(access, invitations, views),
      inject: [OrganizationAccess, INVITATION_REPOSITORY, InvitationViews],
    },
    {
      provide: RequestAccess,
      useFactory: (
        access: OrganizationAccess,
        organizations: OrganizationRepository,
        memberships: MembershipRepository,
        requests: AccessRequestRepository,
        roles: RoleRepository,
        settings: OrganizationSettingsRepository,
        accounts: AccountDirectory,
        notifier: OrganizationNotifier,
        rateLimiter: RateLimiter,
      ) =>
        new RequestAccess({
          access,
          organizations,
          memberships,
          requests,
          roles,
          settings,
          accounts,
          notifier,
          rateLimiter,
        }),
      inject: [
        OrganizationAccess,
        ORGANIZATION_REPOSITORY,
        MEMBERSHIP_REPOSITORY,
        ACCESS_REQUEST_REPOSITORY,
        ROLE_REPOSITORY,
        ORGANIZATION_SETTINGS_REPOSITORY,
        ACCOUNT_DIRECTORY,
        ORGANIZATION_NOTIFIER,
        RATE_LIMITER,
      ],
    },
    {
      provide: ListAccessRequests,
      useFactory: (
        access: OrganizationAccess,
        requests: AccessRequestRepository,
        accounts: AccountDirectory,
      ) => new ListAccessRequests(access, requests, accounts),
      inject: [OrganizationAccess, ACCESS_REQUEST_REPOSITORY, ACCOUNT_DIRECTORY],
    },
    {
      provide: DecideAccessRequest,
      useFactory: (
        access: OrganizationAccess,
        requests: AccessRequestRepository,
        roles: RoleRepository,
        accounts: AccountDirectory,
        notifier: OrganizationNotifier,
      ) => new DecideAccessRequest(access, requests, roles, accounts, notifier),
      inject: [
        OrganizationAccess,
        ACCESS_REQUEST_REPOSITORY,
        ROLE_REPOSITORY,
        ACCOUNT_DIRECTORY,
        ORGANIZATION_NOTIFIER,
      ],
    },
    {
      provide: CancelAccessRequest,
      useFactory: (access: OrganizationAccess, requests: AccessRequestRepository) =>
        new CancelAccessRequest(access, requests),
      inject: [OrganizationAccess, ACCESS_REQUEST_REPOSITORY],
    },
    { provide: ListPermissions, useFactory: () => new ListPermissions() },
    {
      provide: GetOrganizationMembers,
      useFactory: (
        organizations: OrganizationRepository,
        memberships: MembershipRepository,
        roles: RoleRepository,
      ) => new GetOrganizationMembers(organizations, memberships, roles),
      inject: [ORGANIZATION_REPOSITORY, MEMBERSHIP_REPOSITORY, ROLE_REPOSITORY],
    },
    {
      provide: GetOrganizationMembership,
      useFactory: (organizations: OrganizationRepository) =>
        new GetOrganizationMembership(organizations),
      inject: [ORGANIZATION_REPOSITORY],
    },
    {
      provide: ListMyOrganizations,
      useFactory: (
        organizationAccess: OrganizationAccess,
        organizationRepository: OrganizationRepository,
        organizationSettingsRepository: OrganizationSettingsRepository,
      ) =>
        new ListMyOrganizations(
          organizationAccess,
          organizationRepository,
          organizationSettingsRepository,
        ),
      inject: [OrganizationAccess, ORGANIZATION_REPOSITORY, ORGANIZATION_SETTINGS_REPOSITORY],
    },
    {
      provide: CreateOrganization,
      useFactory: (
        organizationAccess: OrganizationAccess,
        organizationRepository: OrganizationRepository,
        organizationSettingsRepository: OrganizationSettingsRepository,
      ) =>
        new CreateOrganization(
          organizationAccess,
          organizationRepository,
          organizationSettingsRepository,
        ),
      inject: [OrganizationAccess, ORGANIZATION_REPOSITORY, ORGANIZATION_SETTINGS_REPOSITORY],
    },
    {
      provide: ConvertOrganizationToTeam,
      useFactory: (
        organizationAccess: OrganizationAccess,
        organizationRepository: OrganizationRepository,
        organizationSettingsRepository: OrganizationSettingsRepository,
      ) =>
        new ConvertOrganizationToTeam(
          organizationAccess,
          organizationRepository,
          organizationSettingsRepository,
        ),
      inject: [OrganizationAccess, ORGANIZATION_REPOSITORY, ORGANIZATION_SETTINGS_REPOSITORY],
    },
    {
      provide: GetOrganization,
      useFactory: (organizationAccess: OrganizationAccess) =>
        new GetOrganization(organizationAccess),
      inject: [OrganizationAccess],
    },
    {
      provide: RenameOrganization,
      useFactory: (
        organizationAccess: OrganizationAccess,
        organizationRepository: OrganizationRepository,
        logos: OrganizationLogos,
      ) => new RenameOrganization(organizationAccess, organizationRepository, logos),
      inject: [OrganizationAccess, ORGANIZATION_REPOSITORY, OrganizationLogos],
    },
    {
      provide: AdminUpdateOrganization,
      useFactory: (organizationRepository: OrganizationRepository, logos: OrganizationLogos) =>
        new AdminUpdateOrganization(organizationRepository, logos),
      inject: [ORGANIZATION_REPOSITORY, OrganizationLogos],
    },
    {
      provide: OrganizationLogos,
      useFactory: (store: OrganizationLogoStore, organizationRepository: OrganizationRepository) =>
        new OrganizationLogos(store, organizationRepository),
      inject: [ORGANIZATION_LOGO_STORE, ORGANIZATION_REPOSITORY],
    },
    {
      provide: ChangeOrganizationLogo,
      useFactory: (organizationAccess: OrganizationAccess, logos: OrganizationLogos) =>
        new ChangeOrganizationLogo(organizationAccess, logos),
      inject: [OrganizationAccess, OrganizationLogos],
    },
    {
      provide: AdminChangeOrganizationLogo,
      useFactory: (organizationRepository: OrganizationRepository, logos: OrganizationLogos) =>
        new AdminChangeOrganizationLogo(organizationRepository, logos),
      inject: [ORGANIZATION_REPOSITORY, OrganizationLogos],
    },
    {
      provide: DeleteOrganization,
      useFactory: (
        organizationAccess: OrganizationAccess,
        organizationRepository: OrganizationRepository,
        commerce: CommerceDirectory,
      ) => new DeleteOrganization(organizationAccess, organizationRepository, commerce),
      inject: [OrganizationAccess, ORGANIZATION_REPOSITORY, ORGANIZATION_COMMERCE_DIRECTORY],
    },
    {
      provide: AdminDeleteOrganization,
      useFactory: (organizationRepository: OrganizationRepository, commerce: CommerceDirectory) =>
        new AdminDeleteOrganization(organizationRepository, commerce),
      inject: [ORGANIZATION_REPOSITORY, ORGANIZATION_COMMERCE_DIRECTORY],
    },
    {
      provide: ListOrganizations,
      useFactory: (
        organizationRepository: OrganizationRepository,
        accountDirectory: AccountDirectory,
        commerceDirectory: CommerceDirectory,
      ) => new ListOrganizations(organizationRepository, accountDirectory, commerceDirectory),
      inject: [ORGANIZATION_REPOSITORY, ACCOUNT_DIRECTORY, ORGANIZATION_COMMERCE_DIRECTORY],
    },
    {
      provide: ORGANIZATION_ACTIVITY_REPOSITORY,
      useFactory: (db: Database) => new PostgresOrganizationActivityRepository(db),
      inject: [DATABASE],
    },
    {
      provide: ListOrganizationActivity,
      useFactory: (organizations: ListOrganizations, activity: OrganizationActivityRepository) =>
        new ListOrganizationActivity(organizations, activity),
      inject: [ListOrganizations, ORGANIZATION_ACTIVITY_REPOSITORY],
    },
    {
      provide: AdminMembers,
      useFactory: (
        organizations: OrganizationRepository,
        memberships: MembershipRepository,
        roles: RoleRepository,
      ) => new AdminMembers(organizations, memberships, roles),
      inject: [ORGANIZATION_REPOSITORY, MEMBERSHIP_REPOSITORY, ROLE_REPOSITORY],
    },
    {
      provide: ListAdminMembers,
      useFactory: (
        organizations: OrganizationRepository,
        memberships: MembershipRepository,
        accounts: AccountDirectory,
      ) => new ListAdminMembers(organizations, memberships, accounts),
      inject: [ORGANIZATION_REPOSITORY, MEMBERSHIP_REPOSITORY, ACCOUNT_DIRECTORY],
    },
    {
      provide: GetAdminOrganization,
      useFactory: (
        organizations: ListOrganizations,
        memberships: MembershipRepository,
        roles: RoleRepository,
        commerce: CommerceDirectory,
      ) => new GetAdminOrganization(organizations, memberships, roles, commerce),
      inject: [
        ListOrganizations,
        MEMBERSHIP_REPOSITORY,
        ROLE_REPOSITORY,
        ORGANIZATION_COMMERCE_DIRECTORY,
      ],
    },
    {
      provide: ReadOrganizationDirectory,
      useFactory: (
        organizations: OrganizationRepository,
        memberships: MembershipRepository,
        invitations: InvitationRepository,
        roles: RoleRepository,
        accounts: AccountDirectory,
        views: InvitationViews,
      ) =>
        new ReadOrganizationDirectory(
          organizations,
          memberships,
          invitations,
          roles,
          accounts,
          views,
        ),
      inject: [
        ORGANIZATION_REPOSITORY,
        MEMBERSHIP_REPOSITORY,
        INVITATION_REPOSITORY,
        ROLE_REPOSITORY,
        ACCOUNT_DIRECTORY,
        InvitationViews,
      ],
    },
    {
      provide: ListAccountOrganizations,
      useFactory: (organizations: OrganizationRepository, accounts: AccountDirectory) =>
        new ListAccountOrganizations(organizations, accounts),
      inject: [ORGANIZATION_REPOSITORY, ACCOUNT_DIRECTORY],
    },
    {
      provide: ReleaseAccount,
      useFactory: (
        organizations: OrganizationRepository,
        memberships: MembershipRepository,
        accessRequests: AccessRequestRepository,
        commerce: CommerceDirectory,
      ) => new ReleaseAccount(organizations, memberships, accessRequests, commerce),
      inject: [
        ORGANIZATION_REPOSITORY,
        MEMBERSHIP_REPOSITORY,
        ACCESS_REQUEST_REPOSITORY,
        ORGANIZATION_COMMERCE_DIRECTORY,
      ],
    },
    {
      provide: ListMembers,
      useFactory: (
        organizationAccess: OrganizationAccess,
        membershipRepository: MembershipRepository,
        roleRepository: RoleRepository,
        accountDirectory: AccountDirectory,
      ) =>
        new ListMembers(organizationAccess, membershipRepository, roleRepository, accountDirectory),
      inject: [OrganizationAccess, MEMBERSHIP_REPOSITORY, ROLE_REPOSITORY, ACCOUNT_DIRECTORY],
    },
    {
      provide: ChangeMemberRole,
      useFactory: (
        organizationAccess: OrganizationAccess,
        membershipRepository: MembershipRepository,
        roleRepository: RoleRepository,
        accountDirectory: AccountDirectory,
      ) =>
        new ChangeMemberRole(
          organizationAccess,
          membershipRepository,
          roleRepository,
          accountDirectory,
        ),
      inject: [OrganizationAccess, MEMBERSHIP_REPOSITORY, ROLE_REPOSITORY, ACCOUNT_DIRECTORY],
    },
    {
      provide: RemoveMember,
      useFactory: (
        organizationAccess: OrganizationAccess,
        membershipRepository: MembershipRepository,
      ) => new RemoveMember(organizationAccess, membershipRepository),
      inject: [OrganizationAccess, MEMBERSHIP_REPOSITORY],
    },
    {
      provide: ListOrganizationRoles,
      useFactory: (organizationAccess: OrganizationAccess, roleRepository: RoleRepository) =>
        new ListOrganizationRoles(organizationAccess, roleRepository),
      inject: [OrganizationAccess, ROLE_REPOSITORY],
    },
    {
      provide: CreateRole,
      useFactory: (roleRepository: RoleRepository) => new CreateRole(roleRepository),
      inject: [ROLE_REPOSITORY],
    },
    {
      provide: ListAdminRoles,
      useFactory: (roleRepository: RoleRepository, projectMembers: ProjectRoleMembers) =>
        new ListAdminRoles(roleRepository, projectMembers),
      inject: [ROLE_REPOSITORY, PROJECT_ROLE_MEMBERS],
    },
    {
      provide: ListRoles,
      useFactory: (roleRepository: RoleRepository) => new ListRoles(roleRepository),
      inject: [ROLE_REPOSITORY],
    },
    {
      provide: UpdateRole,
      useFactory: (roleRepository: RoleRepository) => new UpdateRole(roleRepository),
      inject: [ROLE_REPOSITORY],
    },
    {
      provide: DeleteRole,
      useFactory: (roleRepository: RoleRepository) => new DeleteRole(roleRepository),
      inject: [ROLE_REPOSITORY],
    },
    {
      provide: GetOrganizationSettings,
      useFactory: (organizationSettingsRepository: OrganizationSettingsRepository) =>
        new GetOrganizationSettings(organizationSettingsRepository),
      inject: [ORGANIZATION_SETTINGS_REPOSITORY],
    },
    {
      provide: UpdateOrganizationSettings,
      useFactory: (organizationSettingsRepository: OrganizationSettingsRepository) =>
        new UpdateOrganizationSettings(organizationSettingsRepository),
      inject: [ORGANIZATION_SETTINGS_REPOSITORY],
    },
  ],
  // Other domains reach memberships and roles through apps/api bridges.
  exports: [
    GetOrganizationMembership,
    GetOrganizationMembers,
    ListOrganizations,
    ListRoles,
    ReleaseAccount,
  ],
})
export class OrganizationsModule {}
