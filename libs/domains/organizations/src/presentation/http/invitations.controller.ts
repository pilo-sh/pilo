import { Body, Controller, Get, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { InspectInvitation } from '../../application/inspect-invitation.js';
import { ListMyInvitations } from '../../application/list-my-invitations.js';
import { AcceptInvitation, DeclineInvitation } from '../../application/respond-to-invitation.js';
import {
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

// The invitee's side: the link token is sent in the body, never in a URL.
@ApiTags('Invitations')
@RuntimeRoute(RUNTIME_AREAS.users)
@Controller('invitations')
export class InvitationsController {
  constructor(
    @Inject(InspectInvitation) private readonly inspectInvitation: InspectInvitation,
    @Inject(AcceptInvitation) private readonly acceptInvitation: AcceptInvitation,
    @Inject(DeclineInvitation) private readonly declineInvitation: DeclineInvitation,
    @Inject(ListMyInvitations) private readonly listMine: ListMyInvitations,
  ) {}

  @Get()
  @ApiSessionTokenHeader()
  @ApiOperation({ summary: 'Pending invitations sent to the signed-in person’s email address' })
  @ApiResponse({ status: 200, schema: INVITATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async mine(@SessionToken() sessionToken: string): Promise<InvitationListResponse> {
    try {
      return { items: (await this.listMine.execute({ sessionToken })).map(toInvitationResponse) };
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }

  @Post('inspect')
  @HttpCode(200)
  @ApiOperation({
    summary: 'What an invitation link is about, before signing in',
    description: 'Accepted, declined, revoked and expired invitations are still described.',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 200, schema: INVITATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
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
    summary: 'Accept an invitation sent to the signed-in person’s email address',
    description:
      'Attaches the account to the organization. A person on the waitlist gets access when the instance enables `invitationsGrantAccess`, `ACCESS_PENDING` otherwise.',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 200, schema: ORGANIZATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404, 409)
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

  @Post('decline')
  @HttpCode(204)
  @ApiSessionTokenHeader()
  @ApiOperation({ summary: 'Decline an invitation sent to the signed-in person’s email address' })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 204, description: 'Invitation declined.' })
  @ApiErrorResponses(400, 401, 403, 404, 409)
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
