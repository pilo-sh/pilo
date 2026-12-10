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
import { AcceptProjectAccessRequest } from '../../application/accept-project-access-request.js';
import { CancelProjectAccessRequest } from '../../application/cancel-project-access-request.js';
import { InviteToProject } from '../../application/invite-to-project.js';
import { ListProjectAccessRequests } from '../../application/list-project-access-requests.js';
import { ListProjectInvitations } from '../../application/list-project-invitations.js';
import { RefuseProjectAccessRequest } from '../../application/refuse-project-access-request.js';
import { RequestProjectAccess } from '../../application/request-project-access.js';
import { RevokeProjectInvitation } from '../../application/revoke-project-invitation.js';
import {
  PROJECT_ACCESS_REQUEST_ID_EXAMPLE,
  PROJECT_ID_EXAMPLE,
  PROJECT_INVITATION_ID_EXAMPLE,
  PROJECTS_ERROR_CODES,
} from './projects.constants.js';
import {
  assertProjectAccessRequestId,
  assertProjectId,
  assertProjectInvitationId,
  toProjectAccessRequestResponse,
  toProjectInvitationResponse,
  toProjectsHttpError,
} from './projects.mapper.js';
import {
  CHANGE_PROJECT_MEMBER_ROLE_OPENAPI,
  changeProjectMemberRoleSchema,
  INVITE_TO_PROJECT_OPENAPI,
  inviteToProjectSchema,
  PROJECT_ACCESS_REQUEST_LIST_RESPONSE_OPENAPI,
  PROJECT_ACCESS_REQUEST_RESPONSE_OPENAPI,
  PROJECT_INVITATION_LIST_RESPONSE_OPENAPI,
  PROJECT_INVITATION_RESPONSE_OPENAPI,
  REQUEST_PROJECT_ACCESS_OPENAPI,
  requestProjectAccessSchema,
} from './projects.schemas.js';
import type {
  ChangeProjectMemberRoleBody,
  InviteToProjectBody,
  ProjectAccessRequestListResponse,
  ProjectAccessRequestResponse,
  ProjectInvitationListResponse,
  ProjectInvitationResponse,
  RequestProjectAccessBody,
} from './projects.types.js';

// Sharing a project with people: invitations by email, access requests from people.
@ApiTags('Projects · Access')
@RuntimeRoute(RUNTIME_AREAS.projects)
@ApiSessionTokenHeader()
@Controller('projects/:projectId')
export class ProjectAccessController {
  constructor(
    @Inject(InviteToProject) private readonly inviteToProject: InviteToProject,
    @Inject(ListProjectInvitations) private readonly listInvitations: ListProjectInvitations,
    @Inject(RevokeProjectInvitation) private readonly revokeInvitation: RevokeProjectInvitation,
    @Inject(RequestProjectAccess) private readonly requestAccess: RequestProjectAccess,
    @Inject(ListProjectAccessRequests) private readonly listRequests: ListProjectAccessRequests,
    @Inject(AcceptProjectAccessRequest) private readonly acceptRequest: AcceptProjectAccessRequest,
    @Inject(RefuseProjectAccessRequest) private readonly refuseRequest: RefuseProjectAccessRequest,
    @Inject(CancelProjectAccessRequest) private readonly cancelRequest: CancelProjectAccessRequest,
  ) {}

  @Post('invitations')
  @HttpCode(201)
  @ApiOperation({
    operationId: 'projects.invite',
    summary: 'Invite an email to the project with a project role (project.share)',
    description:
      'The way to share a project with someone outside the organization. Emails a link built from the project `invitationUrlTemplate`, valid 7 days; inviting an email with a pending invitation sends a new link with the new role.',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiBody({ schema: INVITE_TO_PROJECT_OPENAPI })
  @ApiResponse({ status: 201, schema: PROJECT_INVITATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [PROJECTS_ERROR_CODES.invalidRequest],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [
      PROJECTS_ERROR_CODES.invitationNotFound,
      PROJECTS_ERROR_CODES.projectNotFound,
      PROJECTS_ERROR_CODES.roleNotFound,
    ],
    409: [
      PROJECTS_ERROR_CODES.alreadyProjectMember,
      PROJECTS_ERROR_CODES.invitationNotPending,
      PROJECTS_ERROR_CODES.conversionRequired,
    ],
    422: [PROJECTS_ERROR_CODES.invitationsNotConfigured],
    429: [],
  })
  async invite(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(inviteToProjectSchema)) body: InviteToProjectBody,
  ): Promise<ProjectInvitationResponse> {
    assertProjectId(projectId);
    try {
      return toProjectInvitationResponse(
        await this.inviteToProject.execute({ sessionToken, projectId, ...body }),
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Get('invitations')
  @ApiOperation({
    operationId: 'projects.listInvitations',
    summary: 'Pending invitations of the project (project.share)',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: PROJECT_INVITATION_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectNotFound],
  })
  async invitations(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<ProjectInvitationListResponse> {
    assertProjectId(projectId);
    try {
      return pageResponse(
        await this.listInvitations.execute({ sessionToken, projectId, page: pageRequest(page) }),
        toProjectInvitationResponse,
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Delete('invitations/:invitationId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'projects.revokeInvitation',
    summary: 'Revoke a pending project invitation (project.share)',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiParam({ name: 'invitationId', type: String, example: PROJECT_INVITATION_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Invitation revoked.' })
  @ApiErrorCodes({
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.invitationNotFound, PROJECTS_ERROR_CODES.projectNotFound],
    409: [PROJECTS_ERROR_CODES.invitationNotPending],
  })
  async revoke(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Param('invitationId') invitationId: string,
  ): Promise<void> {
    assertProjectId(projectId);
    assertProjectInvitationId(invitationId);
    try {
      await this.revokeInvitation.execute({ sessionToken, projectId, invitationId });
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('access-requests')
  @ApiOperation({
    operationId: 'projects.requestAccess',
    summary: 'Ask to see a project',
    description:
      'For a person with access who cannot see the project (`ALREADY_HAS_ACCESS` otherwise). People holding `project.share` are emailed a link built from the project `accessRequestUrlTemplate`. Asking again returns the pending request (200) instead of creating one (201).',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiBody({ schema: REQUEST_PROJECT_ACCESS_OPENAPI })
  @ApiResponse({
    status: 201,
    description: 'Request created.',
    schema: PROJECT_ACCESS_REQUEST_RESPONSE_OPENAPI,
  })
  @ApiResponse({
    status: 200,
    description: 'A request was already pending.',
    schema: PROJECT_ACCESS_REQUEST_RESPONSE_OPENAPI,
  })
  @ApiErrorCodes({
    400: [PROJECTS_ERROR_CODES.invalidRequest],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending],
    404: [PROJECTS_ERROR_CODES.projectNotFound],
    409: [PROJECTS_ERROR_CODES.alreadyHasAccess],
    422: [PROJECTS_ERROR_CODES.accessRequestsNotConfigured],
    429: [],
  })
  async request(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(requestProjectAccessSchema)) body: RequestProjectAccessBody,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ProjectAccessRequestResponse> {
    assertProjectId(projectId);
    try {
      const result = await this.requestAccess.execute({ sessionToken, projectId, ...body });
      response.status(result.created ? 201 : 200);
      return toProjectAccessRequestResponse(result);
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Get('access-requests')
  @ApiOperation({
    operationId: 'projects.listAccessRequests',
    summary: 'Pending access requests of the project (project.share)',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: PROJECT_ACCESS_REQUEST_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectNotFound],
  })
  async accessRequests(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<ProjectAccessRequestListResponse> {
    assertProjectId(projectId);
    try {
      return pageResponse(
        await this.listRequests.execute({ sessionToken, projectId, page: pageRequest(page) }),
        toProjectAccessRequestResponse,
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('access-requests/:requestId/accept')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'projects.acceptAccessRequest',
    summary: 'Accept a project access request with a project role (project.share)',
    description: 'The requester becomes a project member and is emailed.',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiParam({ name: 'requestId', type: String, example: PROJECT_ACCESS_REQUEST_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_PROJECT_MEMBER_ROLE_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_ACCESS_REQUEST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [
      PROJECTS_ERROR_CODES.accessRequestNotFound,
      PROJECTS_ERROR_CODES.projectNotFound,
      PROJECTS_ERROR_CODES.roleNotFound,
    ],
    409: [PROJECTS_ERROR_CODES.accessRequestNotPending],
  })
  async accept(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Param('requestId') requestId: string,
    @Body(new ZodValidationPipe(changeProjectMemberRoleSchema)) body: ChangeProjectMemberRoleBody,
  ): Promise<ProjectAccessRequestResponse> {
    assertProjectId(projectId);
    assertProjectAccessRequestId(requestId);
    try {
      return toProjectAccessRequestResponse(
        await this.acceptRequest.execute({ sessionToken, projectId, requestId, ...body }),
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('access-requests/:requestId/refuse')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'projects.refuseAccessRequest',
    summary: 'Refuse a project access request (project.share); the requester is emailed',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiParam({ name: 'requestId', type: String, example: PROJECT_ACCESS_REQUEST_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PROJECT_ACCESS_REQUEST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.accessRequestNotFound, PROJECTS_ERROR_CODES.projectNotFound],
    409: [PROJECTS_ERROR_CODES.accessRequestNotPending],
  })
  async refuse(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Param('requestId') requestId: string,
  ): Promise<ProjectAccessRequestResponse> {
    assertProjectId(projectId);
    assertProjectAccessRequestId(requestId);
    try {
      return toProjectAccessRequestResponse(
        await this.refuseRequest.execute({ sessionToken, projectId, requestId }),
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Delete('access-requests/:requestId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'projects.cancelAccessRequest',
    summary: 'Cancel the own pending project access request',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiParam({ name: 'requestId', type: String, example: PROJECT_ACCESS_REQUEST_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Request cancelled.' })
  @ApiErrorCodes({
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [],
    404: [PROJECTS_ERROR_CODES.accessRequestNotFound, PROJECTS_ERROR_CODES.projectNotFound],
    409: [PROJECTS_ERROR_CODES.accessRequestNotPending],
  })
  async cancel(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Param('requestId') requestId: string,
  ): Promise<void> {
    assertProjectId(projectId);
    assertProjectAccessRequestId(requestId);
    try {
      await this.cancelRequest.execute({ sessionToken, projectId, requestId });
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }
}
