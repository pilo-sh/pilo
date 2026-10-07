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
import { AcceptProjectInvitation } from '../../application/accept-project-invitation.js';
import { DeclineProjectInvitation } from '../../application/decline-project-invitation.js';
import { InspectProjectInvitation } from '../../application/inspect-project-invitation.js';
import { ListMyProjectInvitations } from '../../application/list-my-project-invitations.js';
import {
  toProjectInvitationResponse,
  toProjectResponse,
  toProjectsHttpError,
} from './projects.mapper.js';
import {
  INVITATION_TOKEN_OPENAPI,
  invitationTokenSchema,
  PROJECT_INVITATION_LIST_RESPONSE_OPENAPI,
  PROJECT_INVITATION_RESPONSE_OPENAPI,
  PROJECT_RESPONSE_OPENAPI,
} from './projects.schemas.js';
import type {
  InvitationTokenBody,
  ProjectInvitationListResponse,
  ProjectInvitationResponse,
  ProjectResponse,
} from './projects.types.js';

// The invitee's side: the link token is sent in the body, never in a URL.
@ApiTags('Project invitations')
@RuntimeRoute(RUNTIME_AREAS.projects)
@Controller('project-invitations')
export class ProjectInvitationsController {
  constructor(
    @Inject(InspectProjectInvitation) private readonly inspectInvitation: InspectProjectInvitation,
    @Inject(AcceptProjectInvitation) private readonly acceptInvitation: AcceptProjectInvitation,
    @Inject(DeclineProjectInvitation) private readonly declineInvitation: DeclineProjectInvitation,
    @Inject(ListMyProjectInvitations) private readonly listMine: ListMyProjectInvitations,
  ) {}

  @Get()
  @ApiSessionTokenHeader()
  @ApiOperation({ summary: 'Pending project invitations sent to the signed-in person’s email' })
  @ApiResponse({ status: 200, schema: PROJECT_INVITATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async mine(@SessionToken() sessionToken: string): Promise<ProjectInvitationListResponse> {
    try {
      return {
        items: (await this.listMine.execute({ sessionToken })).map(toProjectInvitationResponse),
      };
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('inspect')
  @HttpCode(200)
  @ApiOperation({
    summary: 'What a project invitation link is about, before signing in',
    description: 'Accepted, declined, revoked and expired invitations are still described.',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_INVITATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async inspect(
    @Body(new ZodValidationPipe(invitationTokenSchema)) body: InvitationTokenBody,
  ): Promise<ProjectInvitationResponse> {
    try {
      return toProjectInvitationResponse(await this.inspectInvitation.execute(body));
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('accept')
  @HttpCode(200)
  @ApiSessionTokenHeader()
  @ApiOperation({
    summary: 'Accept a project invitation sent to the signed-in person’s email',
    description:
      'Adds the account to the project. A person on the waitlist gets access when the instance enables the project `invitationsGrantAccess`, `ACCESS_PENDING` otherwise.',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async accept(
    @SessionToken() sessionToken: string,
    @Body(new ZodValidationPipe(invitationTokenSchema)) body: InvitationTokenBody,
  ): Promise<ProjectResponse> {
    try {
      return toProjectResponse(await this.acceptInvitation.execute({ sessionToken, ...body }));
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('decline')
  @HttpCode(204)
  @ApiSessionTokenHeader()
  @ApiOperation({ summary: 'Decline a project invitation sent to the signed-in person’s email' })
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
      throw toProjectsHttpError(error);
    }
  }
}
