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
} from '@nestjs/common';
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
import { AddProjectMember } from '../../application/add-project-member.js';
import { ChangeProjectMemberRole } from '../../application/change-project-member-role.js';
import { CreateProject } from '../../application/create-project.js';
import { DeleteProject } from '../../application/delete-project.js';
import { GetProject } from '../../application/get-project.js';
import { ListProjectMembers } from '../../application/list-project-members.js';
import { ListProjects } from '../../application/list-projects.js';
import { ListSharedProjects } from '../../application/list-shared-projects.js';
import { PinProject } from '../../application/pin-project.js';
import { RemoveProjectMember } from '../../application/remove-project-member.js';
import { UnpinProject } from '../../application/unpin-project.js';
import { UpdateProject } from '../../application/update-project.js';
import {
  ORGANIZATION_ID_EXAMPLE,
  PROJECT_ID_EXAMPLE,
  PROJECT_MEMBER_ID_EXAMPLE,
  PROJECTS_ERROR_CODES,
} from './projects.constants.js';
import {
  assertOrganizationId,
  assertProjectId,
  assertProjectMemberId,
  toProjectMemberResponse,
  toProjectResponse,
  toProjectsHttpError,
} from './projects.mapper.js';
import {
  ADD_PROJECT_MEMBER_OPENAPI,
  addProjectMemberSchema,
  CHANGE_PROJECT_MEMBER_ROLE_OPENAPI,
  changeProjectMemberRoleSchema,
  CREATE_PROJECT_OPENAPI,
  createProjectSchema,
  PROJECT_LIST_RESPONSE_OPENAPI,
  PROJECT_MEMBER_LIST_RESPONSE_OPENAPI,
  PROJECT_MEMBER_RESPONSE_OPENAPI,
  PROJECT_RESPONSE_OPENAPI,
  UPDATE_PROJECT_OPENAPI,
  updateProjectSchema,
} from './projects.schemas.js';
import type {
  AddProjectMemberBody,
  ChangeProjectMemberRoleBody,
  CreateProjectBody,
  ProjectListResponse,
  ProjectMemberListResponse,
  ProjectMemberResponse,
  ProjectResponse,
  UpdateProjectBody,
} from './projects.types.js';

// Routes acting as the signed-in person (API key + X-Session-Token). Projects the person
// cannot see are not found.
@ApiTags('Projects')
@RuntimeRoute(RUNTIME_AREAS.projects)
@ApiSessionTokenHeader()
@Controller()
export class ProjectsController {
  constructor(
    @Inject(ListProjects) private readonly listProjects: ListProjects,
    @Inject(ListSharedProjects) private readonly listShared: ListSharedProjects,
    @Inject(CreateProject) private readonly createProject: CreateProject,
    @Inject(GetProject) private readonly getProject: GetProject,
    @Inject(UpdateProject) private readonly updateProject: UpdateProject,
    @Inject(DeleteProject) private readonly deleteProject: DeleteProject,
    @Inject(PinProject) private readonly pinProject: PinProject,
    @Inject(UnpinProject) private readonly unpinProject: UnpinProject,
    @Inject(ListProjectMembers) private readonly listMembers: ListProjectMembers,
    @Inject(AddProjectMember) private readonly addMember: AddProjectMember,
    @Inject(ChangeProjectMemberRole) private readonly changeMemberRole: ChangeProjectMemberRole,
    @Inject(RemoveProjectMember) private readonly removeMember: RemoveProjectMember,
  ) {}

  @Get('organizations/:organizationId/projects')
  @ApiOperation({
    operationId: 'projects.list',
    summary: 'Projects of an organization the signed-in person can see',
    description:
      'Members see the projects visible to the organization, and restricted ones they are in (all of them with `projects.view_all`); guests see only the projects shared with them. Most recently changed first.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: PROJECT_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending],
    404: [PROJECTS_ERROR_CODES.organizationNotFound],
  })
  async list(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<ProjectListResponse> {
    assertOrganizationId(organizationId);
    try {
      return pageResponse(
        await this.listProjects.execute({ sessionToken, organizationId, page: pageRequest(page) }),
        toProjectResponse,
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('organizations/:organizationId/projects')
  @HttpCode(201)
  @ApiOperation({
    operationId: 'projects.create',
    summary: 'Create a project (projects.create)',
    description: 'The creator becomes a project member with the editor role.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: CREATE_PROJECT_OPENAPI })
  @ApiResponse({ status: 201, schema: PROJECT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [PROJECTS_ERROR_CODES.invalidRequest],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.organizationNotFound],
  })
  async create(
    @SessionToken() sessionToken: string,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(createProjectSchema)) body: CreateProjectBody,
  ): Promise<ProjectResponse> {
    assertOrganizationId(organizationId);
    try {
      return toProjectResponse(
        await this.createProject.execute({ sessionToken, organizationId, ...body }),
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Get('projects/shared')
  @ApiOperation({
    operationId: 'projects.listShared',
    summary: 'Projects shared with the signed-in person in organizations they are not a member of',
  })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: PROJECT_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending],
  })
  async shared(
    @SessionToken() sessionToken: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<ProjectListResponse> {
    try {
      return pageResponse(
        await this.listShared.execute({ sessionToken, page: pageRequest(page) }),
        toProjectResponse,
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Get('projects/:projectId')
  @ApiOperation({
    operationId: 'projects.get',
    summary: '« Is this project the person’s, with which permissions and which reference »',
    description: 'Checked on every opening of the project.',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PROJECT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectNotFound],
  })
  async get(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
  ): Promise<ProjectResponse> {
    assertProjectId(projectId);
    try {
      return toProjectResponse(await this.getProject.execute({ sessionToken, projectId }));
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Patch('projects/:projectId')
  @ApiOperation({
    operationId: 'projects.update',
    summary: 'Change a project',
    description:
      'Name, external reference and metadata need `project.edit`; the visibility needs `project.share`.',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_PROJECT_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [PROJECTS_ERROR_CODES.invalidRequest],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectNotFound],
  })
  async update(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(updateProjectSchema)) body: UpdateProjectBody,
  ): Promise<ProjectResponse> {
    assertProjectId(projectId);
    try {
      return toProjectResponse(
        await this.updateProject.execute({ sessionToken, projectId, changes: body }),
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Delete('projects/:projectId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'projects.delete',
    summary: 'Delete a project (project.delete)',
    description: 'Logical deletion: the project disappears everywhere.',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Project deleted.' })
  @ApiErrorCodes({
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectNotFound],
  })
  async delete(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
  ): Promise<void> {
    assertProjectId(projectId);
    try {
      await this.deleteProject.execute({ sessionToken, projectId });
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Put('projects/:projectId/pin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'projects.pin', summary: 'Pin a project for the signed-in person' })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Project pinned.' })
  @ApiErrorCodes({
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectNotFound],
  })
  async pin(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
  ): Promise<void> {
    assertProjectId(projectId);
    try {
      await this.pinProject.execute({ sessionToken, projectId });
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Delete('projects/:projectId/pin')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'projects.unpin',
    summary: 'Unpin a project for the signed-in person',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Project unpinned.' })
  @ApiErrorCodes({
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectNotFound],
  })
  async unpin(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
  ): Promise<void> {
    assertProjectId(projectId);
    try {
      await this.unpinProject.execute({ sessionToken, projectId });
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Get('projects/:projectId/members')
  @ApiOperation({
    operationId: 'projects.listMembers',
    summary: 'People the project is shared with',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: PROJECT_MEMBER_LIST_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectNotFound],
  })
  async members(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
  ): Promise<ProjectMemberListResponse> {
    assertProjectId(projectId);
    try {
      return pageResponse(
        await this.listMembers.execute({ sessionToken, projectId, page: pageRequest(page) }),
        toProjectMemberResponse,
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('projects/:projectId/members')
  @HttpCode(201)
  @ApiOperation({
    operationId: 'projects.addMember',
    summary: 'Share a project with a member of its organization (project.share)',
    description: 'People outside the organization are invited instead (`NOT_ORGANIZATION_MEMBER`).',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiBody({ schema: ADD_PROJECT_MEMBER_OPENAPI })
  @ApiResponse({ status: 201, schema: PROJECT_MEMBER_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectNotFound, PROJECTS_ERROR_CODES.roleNotFound],
    409: [PROJECTS_ERROR_CODES.alreadyProjectMember],
    422: [PROJECTS_ERROR_CODES.notOrganizationMember],
  })
  async add(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Body(new ZodValidationPipe(addProjectMemberSchema)) body: AddProjectMemberBody,
  ): Promise<ProjectMemberResponse> {
    assertProjectId(projectId);
    try {
      return toProjectMemberResponse(
        await this.addMember.execute({ sessionToken, projectId, ...body }),
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Patch('projects/:projectId/members/:memberId')
  @ApiOperation({
    operationId: 'projects.changeMemberRole',
    summary: 'Change a project member’s role (project.share)',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiParam({ name: 'memberId', type: String, example: PROJECT_MEMBER_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_PROJECT_MEMBER_ROLE_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_MEMBER_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    400: [],
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [
      PROJECTS_ERROR_CODES.projectMemberNotFound,
      PROJECTS_ERROR_CODES.projectNotFound,
      PROJECTS_ERROR_CODES.roleNotFound,
    ],
  })
  async changeRole(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Param('memberId') memberId: string,
    @Body(new ZodValidationPipe(changeProjectMemberRoleSchema)) body: ChangeProjectMemberRoleBody,
  ): Promise<ProjectMemberResponse> {
    assertProjectId(projectId);
    assertProjectMemberId(memberId);
    try {
      return toProjectMemberResponse(
        await this.changeMemberRole.execute({ sessionToken, projectId, memberId, ...body }),
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Delete('projects/:projectId/members/:memberId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'projects.removeMember',
    summary: 'Remove someone from a project (project.share), or leave it',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiParam({ name: 'memberId', type: String, example: PROJECT_MEMBER_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Project member removed.' })
  @ApiErrorCodes({
    401: [PROJECTS_ERROR_CODES.sessionInvalid],
    403: [PROJECTS_ERROR_CODES.accessPending, PROJECTS_ERROR_CODES.forbidden],
    404: [PROJECTS_ERROR_CODES.projectMemberNotFound, PROJECTS_ERROR_CODES.projectNotFound],
  })
  async remove(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
    @Param('memberId') memberId: string,
  ): Promise<void> {
    assertProjectId(projectId);
    assertProjectMemberId(memberId);
    try {
      await this.removeMember.execute({ sessionToken, projectId, memberId });
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }
}
