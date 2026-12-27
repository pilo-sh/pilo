import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { AdminChangeOrganizationLogo } from '../../application/change-organization-logo.js';
import { IMAGE_CONTENT_TYPES, imageBytesOf } from '@pilo/images';
import {
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
  AdminScope,
  ApiQueryParams,
  CSV_CONTENT_TYPE,
} from '@pilo/http';
import { CreateRole } from '../../application/create-role.js';
import { AdminMembers } from '../../application/admin-members.js';
import { AdminUpdateOrganization } from '../../application/rename-organization.js';
import { AdminDeleteOrganization } from '../../application/delete-organization.js';
import { DeleteRole } from '../../application/delete-role.js';
import { GetAdminOrganization } from '../../application/get-admin-organization.js';
import { ListAccountOrganizations } from '../../application/list-account-organizations.js';
import { GetOrganizationSettings } from '../../application/get-organization-settings.js';
import { ListAdminMembers } from '../../application/list-admin-members.js';
import { ListOrganizationActivity } from '../../application/list-organization-activity.js';
import { ListOrganizations } from '../../application/list-organizations.js';
import {
  ACTIVITY_LIST_LIMITS,
  MEMBER_LIST_LIMITS,
} from '../../application/organizations.constants.js';
import { ListPermissions } from '../../application/list-permissions.js';
import { ListAdminRoles } from '../../application/list-admin-roles.js';
import { UpdateOrganizationSettings } from '../../application/update-organization-settings.js';
import { UpdateRole } from '../../application/update-role.js';
import {
  ACCOUNT_ID_EXAMPLE,
  MEMBERSHIP_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  ROLE_ID_EXAMPLE,
} from './organizations.constants.js';
import { assertOrganizationId, isMembershipId, isRoleId } from './organizations.ids.js';
import {
  membershipNotFound,
  roleNotFound,
  toAccountOrganizationsResponse,
  toActivityListResponse,
  toAdminMemberListResponse,
  toAdminOrganizationDetailResponse,
  toAdminOrganizationListResponse,
  toOrganizationSettingsResponse,
  toOrganizationsHttpError,
  toOrganizationsCsv,
  toPermissionCatalogResponse,
  toAdminRoleResponse,
  toRoleResponse,
} from './organizations.mapper.js';
import {
  ACCOUNT_ORGANIZATIONS_RESPONSE_OPENAPI,
  ACTIVITY_LIST_RESPONSE_OPENAPI,
  ADMIN_ORGANIZATION_DETAIL_RESPONSE_OPENAPI,
  ADMIN_ORGANIZATION_LIST_RESPONSE_OPENAPI,
  activityQuerySchema,
  adminMemberQuerySchema,
  ADMIN_MEMBER_LIST_RESPONSE_OPENAPI,
  adminOrganizationListQueryCheckedSchema,
  adminOrganizationExportQuerySchema,
  CREATE_ROLE_OPENAPI,
  createRoleSchema,
  ORGANIZATION_SETTINGS_OPENAPI,
  ORGANIZATION_SETTINGS_RESPONSE_OPENAPI,
  organizationSettingsSchema,
  PERMISSION_CATALOG_RESPONSE_OPENAPI,
  ADMIN_ROLE_LIST_RESPONSE_OPENAPI,
  ROLE_RESPONSE_OPENAPI,
  roleListQuerySchema,
  UPDATE_ROLE_OPENAPI,
  updateRoleSchema,
  LOGO_UPLOAD_OPENAPI,
  UPDATE_ORGANIZATION_OPENAPI,
  updateOrganizationBodySchema,
  CHANGE_MEMBER_ROLE_OPENAPI,
  changeMemberRoleSchema,
  TRANSFER_OWNERSHIP_OPENAPI,
  transferOwnershipSchema,
} from './organizations.schemas.js';
import type {
  AccountOrganizationsResponse,
  AdminOrganizationDetailResponse,
  ActivityListResponse,
  ActivityQueryParams,
  AdminMemberListResponse,
  AdminMemberQueryParams,
  AdminOrganizationListQuery,
  AdminOrganizationExportQuery,
  AdminOrganizationListResponse,
  CreateRoleBody,
  OrganizationSettingsBody,
  OrganizationSettingsResponse,
  PermissionCatalogResponse,
  RoleListQuery,
  AdminRoleListResponse,
  RoleResponse,
  UpdateOrganizationBody,
  UpdateRoleBody,
  ChangeMemberRoleBody,
  TransferOwnershipBody,
} from './organizations.types.js';

// Instance configuration of organizations (ADR-007): roles are instance data.
@AdminRoute(ADMIN_AREAS.identity)
@Controller('admin')
export class OrganizationsAdminController {
  constructor(
    @Inject(AdminChangeOrganizationLogo) private readonly changeLogo: AdminChangeOrganizationLogo,
    @Inject(AdminDeleteOrganization) private readonly deleteOrganization: AdminDeleteOrganization,
    @Inject(AdminUpdateOrganization) private readonly updateOrganization: AdminUpdateOrganization,
    @Inject(AdminMembers) private readonly adminMembers: AdminMembers,
    @Inject(CreateRole) private readonly createRole: CreateRole,
    @Inject(ListAdminRoles) private readonly listRoles: ListAdminRoles,
    @Inject(UpdateRole) private readonly updateRole: UpdateRole,
    @Inject(DeleteRole) private readonly deleteRole: DeleteRole,
    @Inject(ListPermissions) private readonly listPermissions: ListPermissions,
    @Inject(GetOrganizationSettings) private readonly getSettings: GetOrganizationSettings,
    @Inject(GetAdminOrganization) private readonly getOrganization: GetAdminOrganization,
    @Inject(ListAccountOrganizations)
    private readonly listAccountOrganizations: ListAccountOrganizations,
    @Inject(UpdateOrganizationSettings)
    private readonly updateSettings: UpdateOrganizationSettings,
    @Inject(ListOrganizations) private readonly listOrganizations: ListOrganizations,
    @Inject(ListOrganizationActivity) private readonly listActivity: ListOrganizationActivity,
    @Inject(ListAdminMembers) private readonly listMembers: ListAdminMembers,
  ) {}

  @Get('organizations')
  @AdminScope(ADMIN_AREAS.organizations.read)
  @ApiOperation({
    summary: 'List every organization of the instance, newest first',
    description:
      '`q` is an organization id, an owner’s email address (both exact), or part of a name; `commerce` keeps one commercial status. Each item has its commercial state: status, primary product and MRR per currency. Deleted organizations are left out.',
  })
  @ApiQueryParams(adminOrganizationListQueryCheckedSchema)
  @ApiResponse({ status: 200, schema: ADMIN_ORGANIZATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async organizations(
    @Query(new ZodValidationPipe(adminOrganizationListQueryCheckedSchema))
    query: AdminOrganizationListQuery,
  ): Promise<AdminOrganizationListResponse> {
    return toAdminOrganizationListResponse(
      await this.listOrganizations.execute({
        query: query.q,
        commerce: query.commerce,
        sort: query.sort,
        currency: query.currency,
        before: query.cursor,
        limit: query.limit,
      }),
    );
  }

  @Get('organizations/export')
  @AdminScope(ADMIN_AREAS.organizations.read)
  @Header('Content-Type', CSV_CONTENT_TYPE)
  @Header('Content-Disposition', 'attachment; filename="organizations.csv"')
  @ApiOperation({
    summary: 'Export the organizations the filters keep, as CSV',
    description:
      'The filters and sort of the list, without paging: every row, newest first (a sort by money gives its one page). 422 `ORGANIZATION_EXPORT_TOO_LARGE` beyond 10 000 rows (narrow it). Text that a spreadsheet would run as a formula is prefixed with an apostrophe. `mrr` holds each currency as `EUR 2900` (minor units).',
  })
  @ApiQueryParams(adminOrganizationExportQuerySchema)
  @ApiProduces('text/csv')
  @ApiResponse({ status: 200, schema: { type: 'string' } })
  @ApiErrorResponses(400, 401, 422)
  async exportOrganizations(
    @Query(new ZodValidationPipe(adminOrganizationExportQuerySchema))
    query: AdminOrganizationExportQuery,
  ): Promise<string> {
    try {
      return toOrganizationsCsv(
        await this.listOrganizations.export({
          query: query.q,
          commerce: query.commerce,
          sort: query.sort,
          currency: query.currency,
        }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('permissions')
  @ApiOperation({
    summary: 'Permissions Pilo enforces, by role scope',
    description: 'Roles may also hold custom permissions `prefix:name`, enforced by your backend.',
  })
  @ApiResponse({ status: 200, schema: PERMISSION_CATALOG_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  permissions(): PermissionCatalogResponse {
    return toPermissionCatalogResponse(this.listPermissions.execute());
  }

  @Get('roles')
  @ApiOperation({
    summary: 'List roles (built-in and custom), with how many members hold each',
  })
  @ApiQueryParams(roleListQuerySchema)
  @ApiResponse({ status: 200, schema: ADMIN_ROLE_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async list(
    @Query(new ZodValidationPipe(roleListQuerySchema)) query: RoleListQuery,
  ): Promise<AdminRoleListResponse> {
    return { items: (await this.listRoles.execute(query)).map(toAdminRoleResponse) };
  }

  @Post('roles')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a role', description: 'Names are unique per scope.' })
  @ApiBody({ schema: CREATE_ROLE_OPENAPI })
  @ApiResponse({ status: 201, schema: ROLE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async create(
    @Body(new ZodValidationPipe(createRoleSchema)) body: CreateRoleBody,
  ): Promise<RoleResponse> {
    try {
      return toRoleResponse(await this.createRole.execute(body));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Patch('roles/:id')
  @ApiOperation({
    summary: 'Rename a role or change its permissions',
    description:
      'Applies at once to every member holding it. The owner role cannot be changed (`ROLE_PROTECTED`).',
  })
  @ApiParam({ name: 'id', type: String, example: ROLE_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_ROLE_OPENAPI })
  @ApiResponse({ status: 200, schema: ROLE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async update(
    @Param('id') roleId: string,
    @Body(new ZodValidationPipe(updateRoleSchema)) body: UpdateRoleBody,
  ): Promise<RoleResponse> {
    if (!isRoleId(roleId)) {
      throw roleNotFound();
    }
    try {
      return toRoleResponse(await this.updateRole.execute({ roleId, ...body }));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete a custom role',
    description:
      'Built-in roles cannot be deleted (`ROLE_PROTECTED`), nor roles still assigned (`ROLE_IN_USE`).',
  })
  @ApiParam({ name: 'id', type: String, example: ROLE_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Role deleted.' })
  @ApiErrorResponses(401, 404, 409)
  async delete(@Param('id') roleId: string): Promise<void> {
    if (!isRoleId(roleId)) {
      throw roleNotFound();
    }
    try {
      await this.deleteRole.execute({ roleId });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('organizations/settings')
  @AdminScope(ADMIN_AREAS.organizations.read)
  @ApiOperation({ summary: 'Organization settings of the instance' })
  @ApiResponse({ status: 200, schema: ORGANIZATION_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async settings(): Promise<OrganizationSettingsResponse> {
    return toOrganizationSettingsResponse(await this.getSettings.execute());
  }

  @Put('organizations/settings')
  @AdminScope(ADMIN_AREAS.organizations.write)
  @ApiOperation({ summary: 'Change the organization settings of the instance' })
  @ApiBody({ schema: ORGANIZATION_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: ORGANIZATION_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async putSettings(
    @Body(new ZodValidationPipe(organizationSettingsSchema)) body: OrganizationSettingsBody,
  ): Promise<OrganizationSettingsResponse> {
    try {
      return toOrganizationSettingsResponse(await this.updateSettings.execute(body));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  // Declared after organizations/settings, which this path would otherwise match.
  @Get('organizations/:id')
  @AdminScope(ADMIN_AREAS.organizations.read)
  @ApiOperation({
    summary: 'One organization for the customer detail',
    description:
      'The list item (owner, member count, commercial state), with members by role and the revenue collected since the start.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ADMIN_ORGANIZATION_DETAIL_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async organization(@Param('id') id: string): Promise<AdminOrganizationDetailResponse> {
    assertOrganizationId(id);
    try {
      return toAdminOrganizationDetailResponse(await this.getOrganization.execute(id));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Patch('organizations/:id')
  @AdminScope(ADMIN_AREAS.organizations.write)
  @ApiOperation({
    summary: 'Rename an organization, or set its logo address',
    description:
      'The same change as a member’s with organization.update (`PATCH /v1/organizations/{organizationId}`): `name`, `logoUrl` or both. A PERSONAL organization has no name (`ORGANIZATION_CONVERSION_REQUIRED`). Answers the organization as `GET /v1/admin/organizations/{id}` does.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_ORGANIZATION_OPENAPI })
  @ApiResponse({ status: 200, schema: ADMIN_ORGANIZATION_DETAIL_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async updateOrganizationById(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateOrganizationBodySchema)) body: UpdateOrganizationBody,
  ): Promise<AdminOrganizationDetailResponse> {
    assertOrganizationId(id);
    try {
      await this.updateOrganization.execute({ organizationId: id, ...body });
      return toAdminOrganizationDetailResponse(await this.getOrganization.execute(id));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Delete('organizations/:id')
  @HttpCode(204)
  @AdminScope(ADMIN_AREAS.organizations.write)
  @ApiOperation({
    summary: 'Delete an organization',
    description:
      'The same logical deletion as its owner’s (`DELETE /v1/organizations/{organizationId}`): the organization disappears for every member, its data and payment history are kept, and `organization.deleted` is sent with a null `actorAccountId`. Refused with 409 `ORGANIZATION_HAS_ACTIVE_SUBSCRIPTIONS` while it has a running paid subscription; a past one-time purchase does not block. Once deleted, its owner’s account can be deleted.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Organization deleted.' })
  @ApiErrorResponses(401, 404, 409)
  async deleteOne(@Param('id') id: string): Promise<void> {
    assertOrganizationId(id);
    try {
      await this.deleteOrganization.execute(id);
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Put('organizations/:id/logo')
  @HttpCode(204)
  @AdminScope(ADMIN_AREAS.organizations.write)
  @ApiOperation({
    summary: 'Upload an organization’s logo',
    description:
      'The body is the image itself: PNG, JPEG or WebP, recognized by its bytes, 256 KB at most (`PAYLOAD_TOO_LARGE`); SVG and every other format answer `LOGO_FORMAT_UNSUPPORTED`. Its metadata is removed, and Pilo serves it publicly at the organization’s new `logoUrl` (ADR-026).',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiConsumes(...IMAGE_CONTENT_TYPES)
  @ApiBody({ schema: LOGO_UPLOAD_OPENAPI })
  @ApiResponse({ status: 204 })
  @ApiErrorResponses(401, 404, 413, 422)
  async uploadLogo(@Param('id') id: string, @Req() request: Request): Promise<void> {
    assertOrganizationId(id);
    try {
      await this.changeLogo.upload({ organizationId: id, bytes: imageBytesOf(request.body) });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Delete('organizations/:id/logo')
  @HttpCode(204)
  @AdminScope(ADMIN_AREAS.organizations.write)
  @ApiOperation({ summary: 'Remove an organization’s logo' })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 204 })
  @ApiErrorResponses(401, 404)
  async removeLogo(@Param('id') id: string): Promise<void> {
    assertOrganizationId(id);
    try {
      await this.changeLogo.remove({ organizationId: id });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('organizations/:id/activity')
  @AdminScope(ADMIN_AREAS.organizations.read)
  @ApiOperation({
    summary: 'What happened to an organization, newest first',
    description:
      'Every category is always recorded; `categories` keeps some of them (ADR-021). Entries hold ids, never personal data: resolve names through the API.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(activityQuerySchema)
  @ApiResponse({ status: 200, schema: ACTIVITY_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async activity(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(activityQuerySchema)) query: ActivityQueryParams,
  ): Promise<ActivityListResponse> {
    assertOrganizationId(id);
    try {
      return toActivityListResponse(
        await this.listActivity.execute({
          organizationId: id,
          categories: query.categories,
          before: query.cursor,
          limit: query.limit ?? ACTIVITY_LIST_LIMITS.default,
        }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('organizations/:id/members')
  @AdminScope(ADMIN_AREAS.organizations.read)
  @ApiOperation({
    summary: 'The members of an organization, oldest first',
    description:
      'Each current member with its account e-mail and role. A removed member is not listed.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(adminMemberQuerySchema)
  @ApiResponse({ status: 200, schema: ADMIN_MEMBER_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async members(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(adminMemberQuerySchema)) query: AdminMemberQueryParams,
  ): Promise<AdminMemberListResponse> {
    assertOrganizationId(id);
    try {
      return toAdminMemberListResponse(
        await this.listMembers.execute(id, {
          after: query.cursor,
          limit: query.limit ?? MEMBER_LIST_LIMITS.default,
        }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Patch('organizations/:id/members/:membershipId')
  @HttpCode(204)
  @AdminScope(ADMIN_AREAS.organizations.write)
  @ApiOperation({
    summary: 'Change a member’s role',
    description:
      'An organization role; the last owner keeps the owner role (`LAST_OWNER`). No member acts: `member.role_changed` has a null `actorAccountId`.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'membershipId', type: String, example: MEMBERSHIP_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_MEMBER_ROLE_OPENAPI })
  @ApiResponse({ status: 204, description: 'Role changed.' })
  @ApiErrorResponses(400, 401, 404, 409)
  async changeMemberRole(
    @Param('id') id: string,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(changeMemberRoleSchema)) body: ChangeMemberRoleBody,
  ): Promise<void> {
    assertOrganizationId(id);
    if (!isMembershipId(membershipId)) {
      throw membershipNotFound();
    }
    try {
      await this.adminMembers.changeRole({ organizationId: id, membershipId, roleId: body.roleId });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Delete('organizations/:id/members/:membershipId')
  @HttpCode(204)
  @AdminScope(ADMIN_AREAS.organizations.write)
  @ApiOperation({
    summary: 'Remove a member',
    description:
      'The last owner stays (`LAST_OWNER`): transfer the ownership first. `member.removed` has a null `actorAccountId`.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'membershipId', type: String, example: MEMBERSHIP_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Member removed.' })
  @ApiErrorResponses(401, 404, 409)
  async removeMember(
    @Param('id') id: string,
    @Param('membershipId') membershipId: string,
  ): Promise<void> {
    assertOrganizationId(id);
    if (!isMembershipId(membershipId)) {
      throw membershipNotFound();
    }
    try {
      await this.adminMembers.remove({ organizationId: id, membershipId });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post('organizations/:id/ownership-transfer')
  @HttpCode(204)
  @AdminScope(ADMIN_AREAS.organizations.write)
  @ApiOperation({
    summary: 'Transfer an organization’s ownership to one of its members',
    description:
      'The member becomes the owner and every other owner takes `previousOwnerRoleId`, in one change (`member.role_changed` for each, with a null `actorAccountId`).',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: TRANSFER_OWNERSHIP_OPENAPI })
  @ApiResponse({ status: 204, description: 'Ownership transferred.' })
  @ApiErrorResponses(400, 401, 404)
  async transferOwnership(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(transferOwnershipSchema)) body: TransferOwnershipBody,
  ): Promise<void> {
    assertOrganizationId(id);
    if (!isMembershipId(body.membershipId)) {
      throw membershipNotFound();
    }
    try {
      await this.adminMembers.transferOwnership({ organizationId: id, ...body });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('accounts/:id/organizations')
  @AdminScope(ADMIN_AREAS.organizations.read)
  @ApiOperation({ summary: 'The organizations an account belongs to, with its role in each' })
  @ApiParam({ name: 'id', type: String, example: ACCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ACCOUNT_ORGANIZATIONS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async accountOrganizations(@Param('id') id: string): Promise<AccountOrganizationsResponse> {
    try {
      return toAccountOrganizationsResponse(await this.listAccountOrganizations.execute(id));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }
}
