import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo-platform/http';
import { AddEarlyAccessProfile } from '../../application/add-early-access-profile.js';
import { GetEarlyAccessSettings } from '../../application/get-early-access-settings.js';
import { ListEarlyAccessProfiles } from '../../application/list-early-access-profiles.js';
import { RemoveEarlyAccessProfile } from '../../application/remove-early-access-profile.js';
import { UpdateEarlyAccessSettings } from '../../application/update-early-access-settings.js';
import { PROFILE_EXAMPLE } from './early-access.constants.js';
import {
  toEarlyAccessHttpError,
  toEarlyAccessProfileResponse,
  toEarlyAccessSettingsResponse,
} from './early-access.mapper.js';
import {
  CREATE_EARLY_ACCESS_PROFILE_OPENAPI,
  createEarlyAccessProfileSchema,
  EARLY_ACCESS_PROFILE_LIST_RESPONSE_OPENAPI,
  EARLY_ACCESS_PROFILE_RESPONSE_OPENAPI,
  EARLY_ACCESS_SETTINGS_RESPONSE_OPENAPI,
  UPDATE_EARLY_ACCESS_SETTINGS_OPENAPI,
  updateEarlyAccessSettingsSchema,
} from './early-access.schemas.js';
import type {
  CreateEarlyAccessProfileBody,
  EarlyAccessProfileListResponse,
  EarlyAccessProfileResponse,
  EarlyAccessSettingsResponse,
  UpdateEarlyAccessSettingsBody,
} from './early-access.types.js';

// Instance configuration of the early access flow (ADR-007): a new instance starts empty.
@ApiTags('Admin · Early access')
@AdminRoute(ADMIN_AREAS.content)
@Controller('admin/early-access')
export class EarlyAccessAdminController {
  constructor(
    @Inject(AddEarlyAccessProfile) private readonly addProfile: AddEarlyAccessProfile,
    @Inject(ListEarlyAccessProfiles) private readonly listProfiles: ListEarlyAccessProfiles,
    @Inject(RemoveEarlyAccessProfile) private readonly removeProfile: RemoveEarlyAccessProfile,
    @Inject(GetEarlyAccessSettings) private readonly getSettings: GetEarlyAccessSettings,
    @Inject(UpdateEarlyAccessSettings) private readonly updateSettings: UpdateEarlyAccessSettings,
  ) {}

  @Post('profiles')
  @HttpCode(201)
  @ApiOperation({ summary: 'Add a profile to the whitelist visitors can choose from' })
  @ApiBody({ schema: CREATE_EARLY_ACCESS_PROFILE_OPENAPI })
  @ApiResponse({ status: 201, schema: EARLY_ACCESS_PROFILE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async createProfile(
    @Body(new ZodValidationPipe(createEarlyAccessProfileSchema)) body: CreateEarlyAccessProfileBody,
  ): Promise<EarlyAccessProfileResponse> {
    try {
      return toEarlyAccessProfileResponse(await this.addProfile.execute(body));
    } catch (error) {
      throw toEarlyAccessHttpError(error);
    }
  }

  @Get('profiles')
  @ApiOperation({ summary: 'List the profile whitelist' })
  @ApiResponse({ status: 200, schema: EARLY_ACCESS_PROFILE_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async listProfileWhitelist(): Promise<EarlyAccessProfileListResponse> {
    return { items: (await this.listProfiles.execute()).map(toEarlyAccessProfileResponse) };
  }

  @Delete('profiles/:code')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove a profile from the whitelist',
    description: 'Future requests can no longer use it; existing requests keep it.',
  })
  @ApiParam({ name: 'code', example: PROFILE_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Profile removed.' })
  @ApiErrorResponses(401, 404)
  async deleteProfile(@Param('code') code: string): Promise<void> {
    try {
      await this.removeProfile.execute({ code });
    } catch (error) {
      throw toEarlyAccessHttpError(error);
    }
  }

  @Get('settings')
  @ApiOperation({ summary: 'Read the early access settings' })
  @ApiResponse({ status: 200, schema: EARLY_ACCESS_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async readSettings(): Promise<EarlyAccessSettingsResponse> {
    return toEarlyAccessSettingsResponse(await this.getSettings.execute());
  }

  @Put('settings')
  @ApiOperation({ summary: 'Replace the early access settings' })
  @ApiBody({ schema: UPDATE_EARLY_ACCESS_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: EARLY_ACCESS_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async replaceSettings(
    @Body(new ZodValidationPipe(updateEarlyAccessSettingsSchema))
    body: UpdateEarlyAccessSettingsBody,
  ): Promise<EarlyAccessSettingsResponse> {
    try {
      return toEarlyAccessSettingsResponse(await this.updateSettings.execute(body));
    } catch (error) {
      throw toEarlyAccessHttpError(error);
    }
  }
}
