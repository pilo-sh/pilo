import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Res,
  Query,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
  ApiErrorCodes,
  ApiQueryParams,
  pageRequest,
  pageResponse,
  pageQuerySchema,
  type PageQuery,
} from '@pilo/http';
import { CancelAccessRequest } from '../../application/cancel-access-request.js';
import { DecideAccessRequest } from '../../application/decide-access-request.js';
import { InviteMember } from '../../application/invite-member.js';
import { ListAccessRequests } from '../../application/list-access-requests.js';
import { ListInvitations } from '../../application/list-invitations.js';
import { RequestAccess } from '../../application/request-access.js';
import { RevokeInvitation } from '../../application/revoke-invitation.js';
import {
  ACCESS_REQUEST_ID_EXAMPLE,
  INVITATION_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  ORGANIZATIONS_ERROR_CODES,
} from './organizations.constants.js';
import { assertOrganizationId, isAccessRequestId, isInvitationId } from './organizations.ids.js';
import {
  accessRequestNotFound,
  invitationNotFound,
  toAccessRequestResponse,
  toInvitationResponse,
  toOrganizationsHttpError,
} from './organizations.mapper.js';
import {
  ACCEPT_ACCESS_REQUEST_OPENAPI,
  acceptAccessRequestSchema,
  ACCESS_REQUEST_LIST_RESPONSE_OPENAPI,
  ACCESS_REQUEST_RESPONSE_OPENAPI,
  INVITATION_LIST_RESPONSE_OPENAPI,
  INVITATION_RESPONSE_OPENAPI,
  INVITE_MEMBER_OPENAPI,
  inviteMemberSchema,
  REQUEST_ACCESS_OPENAPI,
  requestAccessSchema,
} from './organizations.schemas.js';
import type {
  AcceptAccessRequestBody,
  AccessRequestListResponse,
  AccessRequestResponse,
  InvitationListResponse,
  InvitationResponse,
  InviteMemberBody,
  RequestAccessBody,
} from './organizations.types.js';

function assertAccessRequestId(id: string): void {
  if (!isAccessRequestId(id)) {
    throw accessRequestNotFound();
  }
}

// Joining an organization: invitations sent by members, access requests sent by people.
@ApiTags('Organizations · Access')
@RuntimeRoute(RUNTIME_AREAS.users)
@ApiSessionTokenHeader()
@Controller('organizations/:organizationId')
export class OrganizationAccessController {
  constructor(
    @Inject(InviteMember) private readonly inviteMember: InviteMember,
    @Inject(ListInvitations) private readonly listInvitations: ListInvitations,
    @Inject(RevokeInvitation) private readonly revokeInvitation: RevokeInvitation,
    @Inject(RequestAccess) private readonly requestAccess: RequestAccess,
    @Inject(ListAccessRequests) private readonly listAccessRequests: ListAccessRequests,
    @Inject(DecideAccessRequest) private readonly decideAccessRequest: DecideAccessRequest,
    @Inject(CancelAccessRequest) private readonly cancelAccessRequest: CancelAccessRequest,
  ) {}

  @Post('invitations')
  @HttpCode(201)
  @ApiOperation({
    operationId: 'organizations.invite',
    summary: 'Invite an email with a role (members.invite)',
    description:
      'Emails a link built from `invitationUrlTemplate`, valid 7 days. Inviting an email with a pending invitation sends a new link with the new role. Only owners invite as owner.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: INVITE_MEMBER_OPENAPI })
  @ApiResponse({ status: 201, schema: INVITATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [ORGANIZATIONS_ERROR_CODES.invalidRequest],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [
      ORGANIZATIONS_ERROR_CODES.accessPending,
      ORGANIZATIONS_ERROR_CODES.forbidden,
      ORGANIZATIONS_ERROR_CODES.ownerRequired,
    ],
    404: [
      ORGANIZATIONS_ERROR_CODES.invitationNotFound,
      ORGANIZATIONS_ERROR_CODES.organizationNotFound,
      ORGANIZATIONS_ERROR_CODES.roleNotFound,
    ],
    409: [
      ORGANIZATIONS_ERROR_CODES.alreadyMember,
      ORGANIZATIONS_ERROR_CODES.invitationNotPending,
      ORGANIZATIONS_ERROR_CODES.conversionRequired,
    ],
    422: [ORGANIZATIONS_ERROR_CODES.invitationsNotConfigured],
    429: [],
  })
  async invite(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(inviteMemberSchema)) body: InviteMemberBody,
  ): Promise<InvitationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toInvitationResponse(
        await this.inviteMember.execute({ sessionToken, organizationId, ...body }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('invitations')
  @ApiOperation({
    operationId: 'organizations.listInvitations',
    summary: 'Pending invitations (members.invite)',
    description: 'Invitations past their expiry are listed as `expired` until reissued.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: INVITATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
  })
  async invitations(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<InvitationListResponse> {
    assertOrganizationId(organizationId);
    try {
      return pageResponse(
        await this.listInvitations.execute({
          sessionToken,
          organizationId,
          page: pageRequest(page),
        }),
        toInvitationResponse,
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Delete('invitations/:invitationId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'organizations.revokeInvitation',
    summary: 'Revoke a pending invitation (members.invite)',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'invitationId', type: String, example: INVITATION_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Invitation revoked.' })
  @ApiErrorCodes({
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [
      ORGANIZATIONS_ERROR_CODES.invitationNotFound,
      ORGANIZATIONS_ERROR_CODES.organizationNotFound,
    ],
    409: [ORGANIZATIONS_ERROR_CODES.invitationNotPending],
  })
  async revoke(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    assertOrganizationId(organizationId);
    if (!isInvitationId(invitationId)) {
      throw invitationNotFound();
    }
    try {
      await this.revokeInvitation.execute({ sessionToken, organizationId, invitationId });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post('access-requests')
  @ApiOperation({
    operationId: 'organizations.requestAccess',
    summary: 'Ask to join an organization',
    description:
      'For a person with access who is not a member. Members holding `members.invite` are emailed a link built from `accessRequestUrlTemplate`. Asking again returns the pending request (200) instead of creating one (201).',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: REQUEST_ACCESS_OPENAPI })
  @ApiResponse({
    status: 201,
    description: 'Request created.',
    schema: ACCESS_REQUEST_RESPONSE_OPENAPI,
  })
  @ApiResponse({
    status: 200,
    description: 'A request was already pending.',
    schema: ACCESS_REQUEST_RESPONSE_OPENAPI,
  })
  @ApiErrorCodes({
    400: [ORGANIZATIONS_ERROR_CODES.invalidRequest],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
    409: [ORGANIZATIONS_ERROR_CODES.alreadyMember],
    422: [ORGANIZATIONS_ERROR_CODES.accessRequestsNotConfigured],
    429: [],
  })
  async request(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(requestAccessSchema)) body: RequestAccessBody,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessRequestResponse> {
    assertOrganizationId(organizationId);
    try {
      const result = await this.requestAccess.execute({ sessionToken, organizationId, ...body });
      response.status(result.created ? 201 : 200);
      return toAccessRequestResponse(result);
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Get('access-requests')
  @ApiOperation({
    operationId: 'organizations.listAccessRequests',
    summary: 'Pending access requests (members.invite)',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: ACCESS_REQUEST_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [ORGANIZATIONS_ERROR_CODES.organizationNotFound],
  })
  async accessRequests(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<AccessRequestListResponse> {
    assertOrganizationId(organizationId);
    try {
      return pageResponse(
        await this.listAccessRequests.execute({
          sessionToken,
          organizationId,
          page: pageRequest(page),
        }),
        toAccessRequestResponse,
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post('access-requests/:requestId/accept')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'organizations.acceptAccessRequest',
    summary: 'Accept an access request with a role (members.invite)',
    description: 'The requester becomes a member and is emailed. Only owners give the owner role.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'requestId', type: String, example: ACCESS_REQUEST_ID_EXAMPLE })
  @ApiBody({ schema: ACCEPT_ACCESS_REQUEST_OPENAPI })
  @ApiResponse({ status: 200, schema: ACCESS_REQUEST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [ORGANIZATIONS_ERROR_CODES.invalidRequest],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [
      ORGANIZATIONS_ERROR_CODES.accessPending,
      ORGANIZATIONS_ERROR_CODES.forbidden,
      ORGANIZATIONS_ERROR_CODES.ownerRequired,
    ],
    404: [
      ORGANIZATIONS_ERROR_CODES.accessRequestNotFound,
      ORGANIZATIONS_ERROR_CODES.organizationNotFound,
      ORGANIZATIONS_ERROR_CODES.roleNotFound,
    ],
    409: [ORGANIZATIONS_ERROR_CODES.accessRequestNotPending],
  })
  async accept(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Param('requestId') requestId: string,
    @Body(new ZodValidationPipe(acceptAccessRequestSchema)) body: AcceptAccessRequestBody,
  ): Promise<AccessRequestResponse> {
    assertOrganizationId(organizationId);
    assertAccessRequestId(requestId);
    try {
      return toAccessRequestResponse(
        await this.decideAccessRequest.accept({ sessionToken, organizationId, requestId, ...body }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post('access-requests/:requestId/refuse')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'organizations.refuseAccessRequest',
    summary: 'Refuse an access request (members.invite); the requester is emailed',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'requestId', type: String, example: ACCESS_REQUEST_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ACCESS_REQUEST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.forbidden],
    404: [
      ORGANIZATIONS_ERROR_CODES.accessRequestNotFound,
      ORGANIZATIONS_ERROR_CODES.organizationNotFound,
    ],
    409: [ORGANIZATIONS_ERROR_CODES.accessRequestNotPending],
  })
  async refuse(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Param('requestId') requestId: string,
  ): Promise<AccessRequestResponse> {
    assertOrganizationId(organizationId);
    assertAccessRequestId(requestId);
    try {
      return toAccessRequestResponse(
        await this.decideAccessRequest.refuse({ sessionToken, organizationId, requestId }),
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Delete('access-requests/:requestId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'organizations.cancelAccessRequest',
    summary: 'Cancel the own pending access request',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'requestId', type: String, example: ACCESS_REQUEST_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Request cancelled.' })
  @ApiErrorCodes({
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [],
    404: [
      ORGANIZATIONS_ERROR_CODES.accessRequestNotFound,
      ORGANIZATIONS_ERROR_CODES.organizationNotFound,
    ],
    409: [ORGANIZATIONS_ERROR_CODES.accessRequestNotPending],
  })
  async cancel(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Param('requestId') requestId: string,
  ): Promise<void> {
    assertOrganizationId(organizationId);
    assertAccessRequestId(requestId);
    try {
      await this.cancelAccessRequest.execute({ sessionToken, organizationId, requestId });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }
}
