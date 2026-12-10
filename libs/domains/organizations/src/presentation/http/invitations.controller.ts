import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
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
import { InspectInvitation } from '../../application/inspect-invitation.js';
import { ListMyInvitations } from '../../application/list-my-invitations.js';
import {
  AcceptInvitation,
  AcceptInvitationById,
  DeclineInvitation,
} from '../../application/respond-to-invitation.js';
import { INVITATION_ID_EXAMPLE, ORGANIZATIONS_ERROR_CODES } from './organizations.constants.js';
import { isInvitationId } from './organizations.ids.js';
import {
  invitationNotFound,
  toInvitationResponse,
  toOrganizationResponse,
  toOrganizationsHttpError,
} from './organizations.mapper.js';
import {
  INVITATION_LIST_RESPONSE_OPENAPI,
  INVITATION_RESPONSE_OPENAPI,
  INVITATION_TOKEN_OPENAPI,
  invitationTokenSchema,
  ORGANIZATION_RESPONSE_OPENAPI,
} from './organizations.schemas.js';
import type {
  InvitationListResponse,
  InvitationResponse,
  InvitationTokenBody,
  OrganizationResponse,
} from './organizations.types.js';

// The invitee's side: the link token is sent in the body, never in a URL. An invitation's id is no
// secret: accepting by id asks for the person's verified email address instead (#390).
@ApiTags('Invitations')
@RuntimeRoute(RUNTIME_AREAS.users)
@Controller('invitations')
export class InvitationsController {
  constructor(
    @Inject(InspectInvitation) private readonly inspectInvitation: InspectInvitation,
    @Inject(AcceptInvitation) private readonly acceptInvitation: AcceptInvitation,
    @Inject(AcceptInvitationById) private readonly acceptById: AcceptInvitationById,
    @Inject(DeclineInvitation) private readonly declineInvitation: DeclineInvitation,
    @Inject(ListMyInvitations) private readonly listMine: ListMyInvitations,
  ) {}

  @Get()
  @ApiSessionTokenHeader()
  @ApiOperation({
    operationId: 'invitations.list',
    summary: 'Pending invitations sent to the signed-in person’s email address',
  })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: INVITATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [],
  })
  async mine(
    @SessionToken() sessionToken: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<InvitationListResponse> {
    try {
      return pageResponse(
        await this.listMine.execute({ sessionToken, page: pageRequest(page) }),
        toInvitationResponse,
      );
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post('inspect')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'invitations.inspect',
    summary: 'What an invitation link is about, before signing in',
    description: 'Accepted, declined, revoked and expired invitations are still described.',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 200, schema: INVITATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [],
    403: [],
    404: [ORGANIZATIONS_ERROR_CODES.invitationNotFound],
  })
  async inspect(
    @Body(new ZodValidationPipe(invitationTokenSchema)) body: InvitationTokenBody,
  ): Promise<InvitationResponse> {
    try {
      return toInvitationResponse(await this.inspectInvitation.execute(body));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post('accept')
  @HttpCode(200)
  @ApiSessionTokenHeader()
  @ApiOperation({
    operationId: 'invitations.accept',
    summary: 'Accept an invitation sent to the signed-in person’s email address',
    description:
      'Attaches the account to the organization. A person on the waitlist gets access when the instance enables `invitationsGrantAccess`, `ACCESS_PENDING` otherwise.',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [
      ORGANIZATIONS_ERROR_CODES.accessPending,
      ORGANIZATIONS_ERROR_CODES.invitationEmailMismatch,
    ],
    404: [ORGANIZATIONS_ERROR_CODES.invitationNotFound],
    409: [ORGANIZATIONS_ERROR_CODES.invitationNotPending],
  })
  async accept(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(invitationTokenSchema)) body: InvitationTokenBody,
  ): Promise<OrganizationResponse> {
    try {
      return toOrganizationResponse(await this.acceptInvitation.execute({ sessionToken, ...body }));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post(':invitationId/accept')
  @HttpCode(200)
  @ApiSessionTokenHeader()
  @ApiOperation({
    operationId: 'invitations.acceptById',
    summary: 'Accept an invitation by its id, as the signed-in person it was sent to',
    description:
      'For an invitation of the signed-in person’s own list (`GET /v1/invitations`), without the emailed link: an "accept" button, a command line. The person’s email address must be verified (`EMAIL_NOT_VERIFIED` otherwise) and equal to the invitation’s. An invitation sent to another address is not found, like an unknown id. Same effect as accepting with the link: the membership, `ACCESS_PENDING` for a person on the waitlist unless the instance enables `invitationsGrantAccess`, `INVITATION_NOT_PENDING` once accepted, declined, revoked or expired (`details.status`).',
  })
  @ApiParam({ name: 'invitationId', type: String, example: INVITATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.accessPending, ORGANIZATIONS_ERROR_CODES.emailNotVerified],
    404: [ORGANIZATIONS_ERROR_CODES.invitationNotFound],
    409: [ORGANIZATIONS_ERROR_CODES.invitationNotPending],
  })
  async acceptWithId(
    @SessionToken() sessionToken: string,
    @Param('invitationId') invitationId: string,
  ): Promise<OrganizationResponse> {
    // Malformed ids are not found, like unknown ones.
    if (!isInvitationId(invitationId)) {
      throw invitationNotFound();
    }
    try {
      return toOrganizationResponse(await this.acceptById.execute({ sessionToken, invitationId }));
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post('decline')
  @HttpCode(204)
  @ApiSessionTokenHeader()
  @ApiOperation({
    operationId: 'invitations.decline',
    summary: 'Decline an invitation sent to the signed-in person’s email address',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 204, description: 'Invitation declined.' })
  @ApiErrorCodes({
    400: [],
    401: [ORGANIZATIONS_ERROR_CODES.sessionInvalid],
    403: [ORGANIZATIONS_ERROR_CODES.invitationEmailMismatch],
    404: [ORGANIZATIONS_ERROR_CODES.invitationNotFound],
    409: [ORGANIZATIONS_ERROR_CODES.invitationNotPending],
  })
  async decline(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(invitationTokenSchema)) body: InvitationTokenBody,
  ): Promise<void> {
    try {
      await this.declineInvitation.execute({ sessionToken, ...body });
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }
}
