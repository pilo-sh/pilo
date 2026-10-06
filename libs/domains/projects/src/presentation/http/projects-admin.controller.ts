import { Body, Controller, Get, Inject, Put } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo-platform/http';
import { GetProjectSettings } from '../../application/get-project-settings.js';
import { UpdateProjectSettings } from '../../application/update-project-settings.js';
import { toProjectSettingsResponse, toProjectsHttpError } from './projects.mapper.js';
import {
  PROJECT_SETTINGS_OPENAPI,
  PROJECT_SETTINGS_RESPONSE_OPENAPI,
  projectSettingsSchema,
} from './projects.schemas.js';
import type { ProjectSettingsBody, ProjectSettingsResponse } from './projects.types.js';

@ApiTags('Admin · Projects')
@AdminRoute(ADMIN_AREAS.organizations)
@Controller('admin/projects')
export class ProjectsAdminController {
  constructor(
    @Inject(GetProjectSettings) private readonly getSettings: GetProjectSettings,
    @Inject(UpdateProjectSettings) private readonly updateSettings: UpdateProjectSettings,
  ) {}

  @Get('settings')
  @ApiOperation({ summary: 'Project settings of the instance' })
  @ApiResponse({ status: 200, schema: PROJECT_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async settings(): Promise<ProjectSettingsResponse> {
    return toProjectSettingsResponse(await this.getSettings.execute());
  }

  @Put('settings')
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
}
