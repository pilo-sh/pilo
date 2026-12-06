import { Body, Controller, Get, Inject, Param, Put, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ApiQueryParams,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo/http';
import { GetProjectSettings } from '../../application/get-project-settings.js';
import { ListAdminProjects } from '../../application/list-admin-projects.js';
import { PROJECT_LIST_LIMITS } from '../../application/projects.constants.js';
import { UpdateProjectSettings } from '../../application/update-project-settings.js';
import { ORGANIZATION_ID_EXAMPLE } from './projects.constants.js';
import {
  assertOrganizationId,
  toAdminProjectListResponse,
  toProjectSettingsResponse,
  toProjectsHttpError,
} from './projects.mapper.js';
import {
  ADMIN_PROJECT_LIST_RESPONSE_OPENAPI,
  adminProjectQuerySchema,
  PROJECT_SETTINGS_OPENAPI,
  PROJECT_SETTINGS_RESPONSE_OPENAPI,
  projectSettingsSchema,
} from './projects.schemas.js';
import type {
  AdminProjectListResponse,
  AdminProjectQueryParams,
  ProjectSettingsBody,
  ProjectSettingsResponse,
} from './projects.types.js';

@AdminRoute(ADMIN_AREAS.organizations)
@Controller('admin')
export class ProjectsAdminController {
  constructor(
    @Inject(GetProjectSettings) private readonly getSettings: GetProjectSettings,
    @Inject(UpdateProjectSettings) private readonly updateSettings: UpdateProjectSettings,
    @Inject(ListAdminProjects) private readonly listProjects: ListAdminProjects,
  ) {}

  @Get('projects/settings')
  @ApiOperation({ summary: 'Project settings of the instance' })
  @ApiResponse({ status: 200, schema: PROJECT_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async settings(): Promise<ProjectSettingsResponse> {
    return toProjectSettingsResponse(await this.getSettings.execute());
  }

  @Put('projects/settings')
  @ApiOperation({ summary: 'Change the project settings of the instance' })
  @ApiBody({ schema: PROJECT_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: PROJECT_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async putSettings(
    @Body(new ZodValidationPipe(projectSettingsSchema)) body: ProjectSettingsBody,
  ): Promise<ProjectSettingsResponse> {
    try {
      return toProjectSettingsResponse(await this.updateSettings.execute(body));
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }

  @Get('organizations/:id/projects')
  @ApiOperation({
    summary: 'The projects of an organization, oldest first',
    description: 'A deleted project is not listed.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQueryParams(adminProjectQuerySchema)
  @ApiResponse({ status: 200, schema: ADMIN_PROJECT_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async projects(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(adminProjectQuerySchema)) query: AdminProjectQueryParams,
  ): Promise<AdminProjectListResponse> {
    assertOrganizationId(id);
    try {
      return toAdminProjectListResponse(
        await this.listProjects.execute(id, {
          after: query.cursor,
          limit: query.limit ?? PROJECT_LIST_LIMITS.default,
        }),
      );
    } catch (error) {
      throw toProjectsHttpError(error);
    }
  }
}
