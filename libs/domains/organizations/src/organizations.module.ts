import { Module } from '@nestjs/common';
import { DATABASE, type Database } from '@pilo-platform/database';
import { ChangeMemberRole } from './application/change-member-role.js';
import { CreateOrganization } from './application/create-organization.js';
import { CreateRole } from './application/create-role.js';
import { DeleteOrganization } from './application/delete-organization.js';
import { DeleteRole } from './application/delete-role.js';
import { GetOrganization } from './application/get-organization.js';
import { GetOrganizationSettings } from './application/get-organization-settings.js';
import { ListMembers } from './application/list-members.js';
import { ListMyOrganizations } from './application/list-my-organizations.js';
import { ListOrganizationRoles } from './application/list-organization-roles.js';
import { ListRoles } from './application/list-roles.js';
import { RemoveMember } from './application/remove-member.js';
import { RenameOrganization } from './application/rename-organization.js';
import { UpdateOrganizationSettings } from './application/update-organization-settings.js';
import { UpdateRole } from './application/update-role.js';
import { ListPermissions } from './application/list-permissions.js';
import { OrganizationAccess } from './application/organization-access.js';
import {
  ACCOUNT_DIRECTORY,
  MEMBERSHIP_REPOSITORY,
  ORGANIZATION_REPOSITORY,
  ORGANIZATION_SETTINGS_REPOSITORY,
  PERSON_RESOLVER,
  ROLE_REPOSITORY,
} from './application/organizations.constants.js';
import type {
  AccountDirectory,
  MembershipRepository,
  OrganizationRepository,
  OrganizationSettingsRepository,
  PersonResolver,
  RoleRepository,
} from './application/organizations.types.js';
import { PostgresMembershipRepository } from './infrastructure/postgres-membership.repository.js';
import { PostgresOrganizationSettingsRepository } from './infrastructure/postgres-organization-settings.repository.js';
import { PostgresOrganizationRepository } from './infrastructure/postgres-organization.repository.js';
import { PostgresRoleRepository } from './infrastructure/postgres-role.repository.js';
import { OrganizationsAdminController } from './presentation/http/organizations-admin.controller.js';
import { OrganizationsController } from './presentation/http/organizations.controller.js';

// Use cases stay framework-free: they are wired here with factories. PERSON_RESOLVER and
// ACCOUNT_DIRECTORY are provided by apps/api (bridges to the identity domain).
@Module({
  controllers: [OrganizationsController, OrganizationsAdminController],
  providers: [
    {
      provide: ORGANIZATION_REPOSITORY,
      useFactory: (db: Database) => new PostgresOrganizationRepository(db),
      inject: [DATABASE],
    },
    {
      provide: MEMBERSHIP_REPOSITORY,
      useFactory: (db: Database) => new PostgresMembershipRepository(db),
      inject: [DATABASE],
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
    { provide: ListPermissions, useFactory: () => new ListPermissions() },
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
      ) => new CreateOrganization(organizationAccess, organizationRepository),
      inject: [OrganizationAccess, ORGANIZATION_REPOSITORY],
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
      ) => new RenameOrganization(organizationAccess, organizationRepository),
      inject: [OrganizationAccess, ORGANIZATION_REPOSITORY],
    },
    {
      provide: DeleteOrganization,
      useFactory: (
        organizationAccess: OrganizationAccess,
        organizationRepository: OrganizationRepository,
      ) => new DeleteOrganization(organizationAccess, organizationRepository),
      inject: [OrganizationAccess, ORGANIZATION_REPOSITORY],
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
})
export class OrganizationsModule {}
