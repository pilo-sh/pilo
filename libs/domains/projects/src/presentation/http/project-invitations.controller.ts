import { Body, Controller, Get, HttpCode, Inject, Post, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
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
import { PROJECTS_ERROR_CODES } from './projects.constants.js';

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
  @ApiOperation({
    operationId: 'projectInvitations.list',
    summary: 'Pending project invitations sent to the signed-in person’s email',
  })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: PROJECT_INVITATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [],
  })
  async mine(
    @SessionToken() sessionToken: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<ProjectInvitationListResponse> {
    try {
      return pageResponse(
        await this.listMine.execute({ sessionToken, page: pageRequest(page) }),
        toProjectInvitationResponse,
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('inspect')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'projectInvitations.inspect',
    summary: 'What a project invitation link is about, before signing in',
    description: 'Accepted, declined, revoked and expired invitations are still described.',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_INVITATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [],
    403: [],
    404: [PROJECTS_ERROR_CODES.invitationNotFound],
  })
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
    operationId: 'projectInvitations.accept',
    summary: 'Accept a project invitation sent to the signed-in person’s email',
    description:
      'Adds the account to the project. A person on the waitlist gets access when the instance enables the project `invitationsGrantAccess`, `ACCESS_PENDING` otherwise.',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [
      PROJECTS_ERROR_CODES.accessPending,
      PROJECTS_ERROR_CODES.forbidden,
      PROJECTS_ERROR_CODES.invitationEmailMismatch,
    ],
    404: [PROJECTS_ERROR_CODES.invitationNotFound, PROJECTS_ERROR_CODES.projectNotFound],
    409: [PROJECTS_ERROR_CODES.invitationNotPending],
  })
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
  @ApiOperation({
    operationId: 'projectInvitations.decline',
    summary: 'Decline a project invitation sent to the signed-in person’s email',
  })
  @ApiBody({ schema: INVITATION_TOKEN_OPENAPI })
  @ApiResponse({ status: 204, description: 'Invitation declined.' })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.invitationEmailMismatch],
    404: [PROJECTS_ERROR_CODES.invitationNotFound],
    409: [PROJECTS_ERROR_CODES.invitationNotPending],
  })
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
