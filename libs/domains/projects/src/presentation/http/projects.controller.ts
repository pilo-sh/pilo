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
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiSessionTokenHeader,
  RuntimeRoute,
  SessionToken,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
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

  @Get('organizations/:id/projects')
  @ApiOperation({
    summary: 'Projects of an organization the signed-in person can see',
    description:
      'Members see the projects visible to the organization, and restricted ones they are in (all of them with `projects.view_all`); guests see only the projects shared with them. Most recently changed first.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PROJECT_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async list(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
  ): Promise<ProjectListResponse> {
    assertOrganizationId(organizationId);
    try {
      const views = await this.listProjects.execute({ sessionToken, organizationId });
      return { items: views.map(toProjectResponse) };
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('organizations/:id/projects')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create a project (projects.create)',
    description: 'The creator becomes a project member with the editor role.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: CREATE_PROJECT_OPENAPI })
  @ApiResponse({ status: 201, schema: PROJECT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404)
  async create(
    @SessionToken() sessionToken: string,
    @Param('id') organizationId: string,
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
    summary: 'Projects shared with the signed-in person in organizations they are not a member of',
  })
  @ApiResponse({ status: 200, schema: PROJECT_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403)
  async shared(@SessionToken() sessionToken: string): Promise<ProjectListResponse> {
    try {
      return { items: (await this.listShared.execute({ sessionToken })).map(toProjectResponse) };
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Get('projects/:projectId')
  @ApiOperation({
    summary: '« Is this project the person’s, with which permissions and which reference »',
    description: 'Checked on every opening of the project.',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PROJECT_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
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
    summary: 'Change a project',
    description:
      'Name, external reference and metadata need `project.edit`; the visibility needs `project.share`.',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_PROJECT_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404)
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
    summary: 'Delete a project (project.delete)',
    description: 'Logical deletion: the project disappears everywhere.',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Project deleted.' })
  @ApiErrorResponses(401, 403, 404)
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
  @ApiOperation({ summary: 'Pin a project for the signed-in person' })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Project pinned.' })
  @ApiErrorResponses(401, 403, 404)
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
  @ApiOperation({ summary: 'Unpin a project for the signed-in person' })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Project unpinned.' })
  @ApiErrorResponses(401, 403, 404)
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
  @ApiOperation({ summary: 'People the project is shared with' })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PROJECT_MEMBER_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403, 404)
  async members(
    @SessionToken() sessionToken: string,
    @Param('projectId') projectId: string,
  ): Promise<ProjectMemberListResponse> {
    assertProjectId(projectId);
    try {
      const views = await this.listMembers.execute({ sessionToken, projectId });
      return { items: views.map(toProjectMemberResponse) };
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Post('projects/:projectId/members')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Share a project with a member of its organization (project.share)',
    description: 'People outside the organization are invited instead (`NOT_ORGANIZATION_MEMBER`).',
  })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiBody({ schema: ADD_PROJECT_MEMBER_OPENAPI })
  @ApiResponse({ status: 201, schema: PROJECT_MEMBER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404, 409, 422)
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
  @ApiOperation({ summary: 'Change a project member’s role (project.share)' })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiParam({ name: 'memberId', type: String, example: PROJECT_MEMBER_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_PROJECT_MEMBER_ROLE_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_MEMBER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404)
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
  @ApiOperation({ summary: 'Remove someone from a project (project.share), or leave it' })
  @ApiParam({ name: 'projectId', type: String, example: PROJECT_ID_EXAMPLE })
  @ApiParam({ name: 'memberId', type: String, example: PROJECT_MEMBER_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Project member removed.' })
  @ApiErrorResponses(401, 403, 404)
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
