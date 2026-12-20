import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  RuntimeRoute,
  RUNTIME_AREAS,
  ApiErrorCodes,
  ApiQueryParams,
  pageRequest,
  pageResponse,
  pageQuerySchema,
  type PageQuery,
  ZodValidationPipe,
} from '@pilo/http';
import { ListAccountOrganizations } from '../../application/list-account-organizations.js';
import { ReadOrganizationDirectory } from '../../application/read-organization-directory.js';
import {
  ACCOUNT_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  ORGANIZATIONS_ERROR_CODES,
} from './organizations.constants.js';
import { assertOrganizationId } from './organizations.ids.js';
import {
  toDirectoryAccountOrganization,
  toDirectoryOrganizationResponse,
  toInvitationResponse,
  toDirectoryMemberResponse,
  toOrganizationsHttpError,
} from './organizations.mapper.js';
import {
  DIRECTORY_ACCOUNT_ORGANIZATIONS_RESPONSE_OPENAPI,
  DIRECTORY_ORGANIZATION_RESPONSE_OPENAPI,
  INVITATION_LIST_RESPONSE_OPENAPI,
  DIRECTORY_MEMBER_LIST_RESPONSE_OPENAPI,
} from './organizations.schemas.js';
import type {
  DirectoryAccountOrganizationsResponse,
  DirectoryOrganizationResponse,
  InvitationListResponse,
  DirectoryMemberListResponse,
} from './organizations.types.js';

// What an application's backend reads by itself, with its API key alone and no person's session
// (`organizations.read`, ADR-013 § 8): to resynchronize after missed events, for instance. Reads
// only: every change of an organization stays a person's act, on the `users.act` routes. The key
// names the application, so an organization or an account of another one is not found, like an
// unknown one.
@ApiTags('Organizations · Directory')
@RuntimeRoute(RUNTIME_AREAS.organizations)
@Controller('directory')
export class OrganizationsDirectoryController {
  constructor(
    @Inject(ReadOrganizationDirectory) private readonly directory: ReadOrganizationDirectory,
    @Inject(ListAccountOrganizations)
    private readonly listAccountOrganizations: ListAccountOrganizations,
  ) {}

  @Get('organizations/:organizationId')
  @ApiOperation({
    operationId: 'directory.getOrganization',
    summary: 'An organization, read by your backend without a person',
    description:
      'A deleted organization is not found: after a missed `organization.deleted` event, a 404 here says so.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: DIRECTORY_ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [],
    403: [],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
  })
  async organization(
    @Param('organizationId') organizationId: string,
  ): Promise<DirectoryOrganizationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toDirectoryOrganizationResponse(await this.directory.organization(organizationId));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('organizations/:organizationId/members')
  @ApiOperation({
    operationId: 'directory.listMembers',
    summary: 'Members of an organization with their roles, without a person',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: DIRECTORY_MEMBER_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [],
    403: [],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
  })
  async members(
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<DirectoryMemberListResponse> {
    assertOrganizationId(organizationId);
    try {
      return pageResponse(
        await this.directory.members(organizationId, pageRequest(page)),
        toDirectoryMemberResponse,
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('organizations/:organizationId/invitations')
  @ApiOperation({
    operationId: 'directory.listInvitations',
    summary: 'Pending invitations of an organization, without a person',
    description: 'Expired ones included, reported as `expired`. Never the link token.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: INVITATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [],
    403: [],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
  })
  async invitations(
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<InvitationListResponse> {
    assertOrganizationId(organizationId);
    try {
      return pageResponse(
        await this.directory.pendingInvitations(organizationId, pageRequest(page)),
        toInvitationResponse,
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('accounts/:accountId/organizations')
  @ApiOperation({
    operationId: 'directory.listAccountOrganizations',
    summary: 'The organizations an account belongs to, with its role in each, without a person',
  })
  @ApiParam({ name: 'accountId', type: String, example: ACCOUNT_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: DIRECTORY_ACCOUNT_ORGANIZATIONS_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [],
    403: [],
    404: [ORGANIZATIONS_ERROR_CODES.accountNotFound],
  })
  async accountOrganizations(
    @Param('accountId') accountId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<DirectoryAccountOrganizationsResponse> {
    try {
      return pageResponse(
        await this.listAccountOrganizations.page(accountId, pageRequest(page)),
        toDirectoryAccountOrganization,
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }
}
