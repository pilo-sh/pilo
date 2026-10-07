import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { ChangeMemberRole } from '../../application/change-member-role.js';
import { CreateOrganization } from '../../application/create-organization.js';
import { DeleteOrganization } from '../../application/delete-organization.js';
import { GetOrganization } from '../../application/get-organization.js';
import { ListMembers } from '../../application/list-members.js';
import { ListMyOrganizations } from '../../application/list-my-organizations.js';
import { ListOrganizationRoles } from '../../application/list-organization-roles.js';
import { RemoveMember } from '../../application/remove-member.js';
import { RenameOrganization } from '../../application/rename-organization.js';
import { ConvertOrganizationToTeam } from '../../application/convert-organization-to-team.js';
import { MEMBERSHIP_ID_EXAMPLE, ORGANIZATION_ID_EXAMPLE } from './organizations.constants.js';
import { assertOrganizationId, isMembershipId } from './organizations.ids.js';
import {
  membershipNotFound,
  toMemberResponse,
  toOrganizationResponse,
  toOrganizationsHttpError,
  toRoleResponse,
} from './organizations.mapper.js';
import {
  CHANGE_MEMBER_ROLE_OPENAPI,
  changeMemberRoleSchema,
  MEMBER_LIST_RESPONSE_OPENAPI,
  MEMBER_RESPONSE_OPENAPI,
  ORGANIZATION_LIST_RESPONSE_OPENAPI,
  CREATE_ORGANIZATION_OPENAPI,
  ORGANIZATION_NAME_OPENAPI,
  ORGANIZATION_RESPONSE_OPENAPI,
  createOrganizationSchema,
  organizationNameBodySchema,
  ROLE_LIST_RESPONSE_OPENAPI,
} from './organizations.schemas.js';
import type {
  ChangeMemberRoleBody,
  MemberListResponse,
  MemberResponse,
  OrganizationListResponse,
  CreateOrganizationBody,
  OrganizationNameBody,
  OrganizationResponse,
  RoleListResponse,
} from './organizations.types.js';

// Routes acting as the signed-in person (API key + X-Session-Token). People still on the
// waitlist get ACCESS_PENDING; organizations the person is not a member of are not found.
@ApiTags('Organizations')
@RuntimeRoute(RUNTIME_AREAS.users)
@ApiSessionTokenHeader()
@Controller('organizations')
export class OrganizationsController {
  constructor(
    @Inject(ListMyOrganizations) private readonly listMine: ListMyOrganizations,
    @Inject(CreateOrganization) private readonly createOrganization: CreateOrganization,
    @Inject(GetOrganization) private readonly getOrganization: GetOrganization,
    @Inject(RenameOrganization) private readonly renameOrganization: RenameOrganization,
    @Inject(ConvertOrganizationToTeam)
    private readonly convertOrganization: ConvertOrganizationToTeam,
    @Inject(DeleteOrganization) private readonly deleteOrganization: DeleteOrganization,
    @Inject(ListMembers) private readonly listMembers: ListMembers,
    @Inject(ChangeMemberRole) private readonly changeMemberRole: ChangeMemberRole,
    @Inject(RemoveMember) private readonly removeMember: RemoveMember,
    @Inject(ListOrganizationRoles) private readonly listRoles: ListOrganizationRoles,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'The signed-in person’s organizations',
    description:
      'For a person with access: their PERSONAL organization is created whenever it is missing while the instance enables ensurePersonalOrganization; otherwise, at their first call, a TEAM when they belong to none and autoCreateOrganization is on (once per account).',
  })
  @ApiResponse({ status: 200, schema: ORGANIZATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403)
  async list(@SessionToken() sessionToken: string): Promise<OrganizationListResponse> {
    try {
      return { items: (await this.listMine.execute({ sessionToken })).map(toOrganizationResponse) };
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create an organization; the signed-in person becomes its owner',
    description:
      'A TEAM (named) or the person’s PERSONAL organization, among the kinds the instance enables (ORGANIZATION_KIND_DISABLED otherwise).',
  })
  @ApiBody({ schema: CREATE_ORGANIZATION_OPENAPI })
  @ApiResponse({ status: 201, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 409)
  async create(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(createOrganizationSchema)) body: CreateOrganizationBody,
  ): Promise<OrganizationResponse> {
    try {
      return toOrganizationResponse(
        await this.createOrganization.execute({ sessionToken, ...body }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get(':id')
  @ApiOperation({ summary: 'An organization, with the signed-in person’s role and permissions' })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async get(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<OrganizationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toOrganizationResponse(
        await this.getOrganization.execute({ sessionToken, organizationId }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename an organization (organization.update)' })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: ORGANIZATION_NAME_OPENAPI })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404)
  async rename(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
    @Body(new ZodValidationPipe(organizationNameBodySchema)) body: OrganizationNameBody,
  ): Promise<OrganizationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toOrganizationResponse(
        await this.renameOrganization.execute({ sessionToken, organizationId, ...body }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post(':id/convert-to-team')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Convert a PERSONAL organization to a TEAM (organization.update)',
    description:
      'Explicit and one-way. The organization keeps its id: projects, subscriptions, purchases, credits, usage and billing stay where they are. Needed before inviting.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: ORGANIZATION_NAME_OPENAPI })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async convertToTeam(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
    @Body(new ZodValidationPipe(organizationNameBodySchema)) body: OrganizationNameBody,
  ): Promise<OrganizationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toOrganizationResponse(
        await this.convertOrganization.execute({ sessionToken, organizationId, ...body }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete an organization (organization.delete)',
    description: 'Logical deletion: the organization disappears for every member.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Organization deleted.' })
  @ApiErrorResponses(401, 403, 404)
  async delete(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<void> {
    assertOrganizationId(organizationId);
    try {
      await this.deleteOrganization.execute({ sessionToken, organizationId });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'Members of an organization' })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: MEMBER_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async members(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<MemberListResponse> {
    assertOrganizationId(organizationId);
    try {
      return {
        items: (await this.listMembers.execute({ sessionToken, organizationId })).map(
          toMemberResponse,
        ),
      };
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Patch(':id/members/:membershipId')
  @ApiOperation({
    summary: 'Change a member’s role (members.manage)',
    description: 'Only owners give or take the owner role; the last owner keeps it (`LAST_OWNER`).',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'membershipId', type: String, example: MEMBERSHIP_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_MEMBER_ROLE_OPENAPI })
  @ApiResponse({ status: 200, schema: MEMBER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async changeRole(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(changeMemberRoleSchema)) body: ChangeMemberRoleBody,
  ): Promise<MemberResponse> {
    assertOrganizationId(organizationId);
    if (!isMembershipId(membershipId)) {
      throw membershipNotFound();
    }
    try {
      return toMemberResponse(
        await this.changeMemberRole.execute({
          sessionToken,
          organizationId,
          membershipId,
          ...body,
        }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Delete(':id/members/:membershipId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove a member (members.manage), or leave with the own membership',
    description: 'Only owners remove an owner; the last owner cannot leave (`LAST_OWNER`).',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'membershipId', type: String, example: MEMBERSHIP_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Member removed.' })
  @ApiErrorResponses(401, 403, 404, 409)
  async remove(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
    @Param('membershipId') membershipId: string,
  ): Promise<void> {
    assertOrganizationId(organizationId);
    if (!isMembershipId(membershipId)) {
      throw membershipNotFound();
    }
    try {
      await this.removeMember.execute({ sessionToken, organizationId, membershipId });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get(':id/roles')
  @ApiOperation({ summary: 'Roles members can be given (organization and project scopes)' })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ROLE_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async roles(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<RoleListResponse> {
    assertOrganizationId(organizationId);
    try {
      return {
        items: (await this.listRoles.execute({ sessionToken, organizationId })).map(toRoleResponse),
      };
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }
}
