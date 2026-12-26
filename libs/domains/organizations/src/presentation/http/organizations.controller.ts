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
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
  ApiErrorCodes,
  ApiQueryParams,
  pageOf,
  pageRequest,
  pageResponse,
  pageQuerySchema,
  type PageQuery,
} from '@pilo/http';
import { ChangeMemberRole } from '../../application/change-member-role.js';
import { CreateOrganization } from '../../application/create-organization.js';
import { DeleteOrganization } from '../../application/delete-organization.js';
import { GetOrganization } from '../../application/get-organization.js';
import { ListMembers } from '../../application/list-members.js';
import { ListMyOrganizations } from '../../application/list-my-organizations.js';
import { ListOrganizationRoles } from '../../application/list-organization-roles.js';
import { RemoveMember } from '../../application/remove-member.js';
import { RenameOrganization } from '../../application/rename-organization.js';
import { ChangeOrganizationLogo } from '../../application/change-organization-logo.js';
import { IMAGE_CONTENT_TYPES, imageBytesOf } from '@pilo/images';
import { ConvertOrganizationToTeam } from '../../application/convert-organization-to-team.js';
import {
  MEMBERSHIP_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  ORGANIZATIONS_ERROR_CODES,
} from './organizations.constants.js';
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
  LOGO_UPLOAD_OPENAPI,
  UPDATE_ORGANIZATION_OPENAPI,
  updateOrganizationBodySchema,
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
  UpdateOrganizationBody,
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
    @Inject(ChangeOrganizationLogo) private readonly changeLogo: ChangeOrganizationLogo,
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
    operationId: 'organizations.list',
    summary: 'The signed-in person’s organizations',
    description:
      'For a person with access: their PERSONAL organization is created whenever it is missing while the instance enables ensurePersonalOrganization; otherwise, at their first call, a TEAM when they belong to none and autoCreateOrganization is on (once per account).',
  })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: ORGANIZATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending],
  })
  async list(
    @SessionToken() sessionToken: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<OrganizationListResponse> {
    try {
      return pageResponse(
        await this.listMine.execute({ sessionToken, page: pageRequest(page) }),
        toOrganizationResponse,
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    operationId: 'organizations.create',
    summary: 'Create an organization; the signed-in person becomes its owner',
    description:
      'A TEAM (named) or the person’s PERSONAL organization, among the kinds the instance enables (ORGANIZATION_KIND_DISABLED otherwise).',
  })
  @ApiBody({ schema: CREATE_ORGANIZATION_OPENAPI })
  @ApiResponse({ status: 201, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [ORGANIZATIONS_ERROR_CODES.invalidRequest],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending],
    409: [
      ORGANIZATIONS_ERROR_CODES.organizationKindDisabled,
      ORGANIZATIONS_ERROR_CODES.personalOrganizationExists,
    ],
  })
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

  @Get(':organizationId')
  @ApiOperation({
    operationId: 'organizations.get',
    summary: 'An organization, with the signed-in person’s role and permissions',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
  })
  async get(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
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

  @Patch(':organizationId')
  @ApiOperation({
    operationId: 'organizations.update',
    summary: 'Rename an organization, or set its logo address (organization.update)',
    description:
      'Takes `name`, `logoUrl` or both. `logoUrl` is the application’s own https address for the logo (Pilo never fetches it), or null to remove the logo; it replaces an image Pilo stored. A PERSONAL organization has no name (`CONVERSION_REQUIRED`), but may have a logo.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_ORGANIZATION_OPENAPI })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [ORGANIZATIONS_ERROR_CODES.invalidRequest],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
    409: [ORGANIZATIONS_ERROR_CODES.conversionRequired],
  })
  async rename(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(updateOrganizationBodySchema)) body: UpdateOrganizationBody,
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

  @Put(':organizationId/logo')
  @ApiOperation({
    operationId: 'organizations.uploadLogo',
    summary: 'Upload the organization’s logo (organization.update)',
    description:
      'The body is the image itself: PNG, JPEG or WebP, recognized by its bytes, 256 KB at most (`PAYLOAD_TOO_LARGE`); SVG and every other format answer `LOGO_FORMAT_UNSUPPORTED`. Its metadata (EXIF, XMP, text) is removed. Pilo serves it publicly at the new `logoUrl`, a path of this API that changes at each upload (ADR-026).',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiConsumes(...IMAGE_CONTENT_TYPES)
  @ApiBody({ schema: LOGO_UPLOAD_OPENAPI })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
    413: [ORGANIZATIONS_ERROR_CODES.payloadTooLarge],
    422: [ORGANIZATIONS_ERROR_CODES.logoFormatUnsupported],
  })
  async uploadLogo(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Req() request: Request,
  ): Promise<OrganizationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toOrganizationResponse(
        await this.changeLogo.upload({
          sessionToken,
          organizationId,
          bytes: imageBytesOf(request.body),
        }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Delete(':organizationId/logo')
  @ApiOperation({
    operationId: 'organizations.removeLogo',
    summary: 'Remove the organization’s logo (organization.update)',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
  })
  async removeLogo(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
  ): Promise<OrganizationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toOrganizationResponse(await this.changeLogo.remove({ sessionToken, organizationId }));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post(':organizationId/convert-to-team')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'organizations.convertToTeam',
    summary: 'Convert a PERSONAL organization to a TEAM (organization.update)',
    description:
      'Explicit and one-way. The organization keeps its id: projects, subscriptions, purchases, credits, usage and billing stay where they are. Needed before inviting.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: ORGANIZATION_NAME_OPENAPI })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [ORGANIZATIONS_ERROR_CODES.invalidRequest],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
    409: [
      ORGANIZATIONS_ERROR_CODES.alreadyTeam,
      ORGANIZATIONS_ERROR_CODES.organizationKindDisabled,
    ],
  })
  async convertToTeam(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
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

  @Delete(':organizationId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'organizations.delete',
    summary: 'Delete an organization (organization.delete)',
    description:
      'Logical deletion: the organization disappears for every member. Refused with 409 `ORGANIZATION_HAS_ACTIVE_SUBSCRIPTIONS` while it has a running paid subscription; a past one-time purchase does not block.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Organization deleted.' })
  @ApiErrorCodes({
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
    409: [ORGANIZATIONS_ERROR_CODES.organizationHasActiveSubscriptions],
  })
  async delete(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
  ): Promise<void> {
    assertOrganizationId(organizationId);
    try {
      await this.deleteOrganization.execute({ sessionToken, organizationId });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get(':organizationId/members')
  @ApiOperation({ operationId: 'organizations.listMembers', summary: 'Members of an organization' })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: MEMBER_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
  })
  async members(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<MemberListResponse> {
    assertOrganizationId(organizationId);
    try {
      return pageResponse(
        await this.listMembers.execute({ sessionToken, organizationId, page: pageRequest(page) }),
        toMemberResponse,
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Patch(':organizationId/members/:membershipId')
  @ApiOperation({
    operationId: 'organizations.changeMemberRole',
    summary: 'Change a member’s role (members.manage)',
    description: 'Only owners give or take the owner role; the last owner keeps it (`LAST_OWNER`).',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'membershipId', type: String, example: MEMBERSHIP_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_MEMBER_ROLE_OPENAPI })
  @ApiResponse({ status: 200, schema: MEMBER_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [ORGANIZATIONS_ERROR_CODES.invalidRequest],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [
      ORGANIZATIONS_ERROR_CODES.accessPending,
      ORGANIZATIONS_ERROR_CODES.forbidden,
      ORGANIZATIONS_ERROR_CODES.ownerRequired,
    ],
    404: [
      ORGANIZATIONS_ERROR_CODES.membershipNotFound,
      ORGANIZATIONS_ERROR_CODES.organizationNotFound,
      ORGANIZATIONS_ERROR_CODES.roleNotFound,
    ],
    409: [ORGANIZATIONS_ERROR_CODES.lastOwner],
  })
  async changeRole(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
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

  @Delete(':organizationId/members/:membershipId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'organizations.removeMember',
    summary: 'Remove a member (members.manage), or leave with the own membership',
    description: 'Only owners remove an owner; the last owner cannot leave (`LAST_OWNER`).',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'membershipId', type: String, example: MEMBERSHIP_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Member removed.' })
  @ApiErrorCodes({
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [
      ORGANIZATIONS_ERROR_CODES.accessPending,
      ORGANIZATIONS_ERROR_CODES.forbidden,
      ORGANIZATIONS_ERROR_CODES.ownerRequired,
    ],
    404: [
      ORGANIZATIONS_ERROR_CODES.membershipNotFound,
      ORGANIZATIONS_ERROR_CODES.organizationNotFound,
    ],
    409: [ORGANIZATIONS_ERROR_CODES.lastOwner],
  })
  async remove(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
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

  @Get(':organizationId/roles')
  @ApiOperation({
    operationId: 'organizations.listRoles',
    summary: 'Roles members can be given (organization and project scopes)',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: ROLE_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
  })
  async roles(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<RoleListResponse> {
    assertOrganizationId(organizationId);
    try {
      return pageOf(
        (await this.listRoles.execute({ sessionToken, organizationId })).map(toRoleResponse),
        page,
        (item) => item.id,
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }
}
