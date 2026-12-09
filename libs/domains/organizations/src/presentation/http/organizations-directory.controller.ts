import { Controller, Get, Inject, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorResponses, RuntimeRoute, RUNTIME_AREAS } from '@pilo/http';
import { ListAccountOrganizations } from '../../application/list-account-organizations.js';
import { ReadOrganizationDirectory } from '../../application/read-organization-directory.js';
import { ACCOUNT_ID_EXAMPLE, ORGANIZATION_ID_EXAMPLE } from './organizations.constants.js';
import { assertOrganizationId } from './organizations.ids.js';
import {
  toDirectoryAccountOrganizationsResponse,
  toDirectoryOrganizationResponse,
  toInvitationResponse,
  toMemberResponse,
  toOrganizationsHttpError,
} from './organizations.mapper.js';
import {
  DIRECTORY_ACCOUNT_ORGANIZATIONS_RESPONSE_OPENAPI,
  DIRECTORY_ORGANIZATION_RESPONSE_OPENAPI,
  INVITATION_LIST_RESPONSE_OPENAPI,
  MEMBER_LIST_RESPONSE_OPENAPI,
} from './organizations.schemas.js';
import type {
  DirectoryAccountOrganizationsResponse,
  DirectoryOrganizationResponse,
  InvitationListResponse,
  MemberListResponse,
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

  @Get('organizations/:id')
  @ApiOperation({
    summary: 'An organization, read by your backend without a person',
    description:
      'A deleted organization is not found: after a missed `organization.deleted` event, a 404 here says so.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: DIRECTORY_ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async organization(@Param('id') organizationId: string): Promise<DirectoryOrganizationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toDirectoryOrganizationResponse(await this.directory.organization(organizationId));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('organizations/:id/members')
  @ApiOperation({ summary: 'Members of an organization with their roles, without a person' })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: MEMBER_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async members(@Param('id') organizationId: string): Promise<MemberListResponse> {
    assertOrganizationId(organizationId);
    try {
      return { items: (await this.directory.members(organizationId)).map(toMemberResponse) };
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('organizations/:id/invitations')
  @ApiOperation({
    summary: 'Pending invitations of an organization, without a person',
    description: 'Expired ones included, reported as `expired`. Never the link token.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: INVITATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async invitations(@Param('id') organizationId: string): Promise<InvitationListResponse> {
    assertOrganizationId(organizationId);
    try {
      return {
        items: (await this.directory.pendingInvitations(organizationId)).map(toInvitationResponse),
      };
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('accounts/:accountId/organizations')
  @ApiOperation({
    summary: 'The organizations an account belongs to, with its role in each, without a person',
  })
  @ApiParam({ name: 'accountId', type: String, example: ACCOUNT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: DIRECTORY_ACCOUNT_ORGANIZATIONS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async accountOrganizations(
    @Param('accountId') accountId: string,
  ): Promise<DirectoryAccountOrganizationsResponse> {
    try {
      return toDirectoryAccountOrganizationsResponse(
        await this.listAccountOrganizations.execute(accountId),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }
}
