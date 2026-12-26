import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ApiQueryParams,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo/http';
import { EARLY_ACCESS_REQUEST_LIST_LIMITS } from '../../application/early-access.constants.js';
import { InviteEarlyAccessRequest } from '../../application/invite-early-access-request.js';
import {
  DeclineEarlyAccessRequest,
  DeleteEarlyAccessRequest,
} from '../../application/decline-early-access-request.js';
import { ListEarlyAccessRequests } from '../../application/list-early-access-requests.js';
import { AddEarlyAccessProfile } from '../../application/add-early-access-profile.js';
import { GetEarlyAccessSettings } from '../../application/get-early-access-settings.js';
import { ListEarlyAccessProfiles } from '../../application/list-early-access-profiles.js';
import { RemoveEarlyAccessProfile } from '../../application/remove-early-access-profile.js';
import { UpdateEarlyAccessSettings } from '../../application/update-early-access-settings.js';
import { EARLY_ACCESS_REQUEST_ID_EXAMPLE, PROFILE_EXAMPLE } from './early-access.constants.js';
import {
  earlyAccessRequestNotFound,
  isEarlyAccessRequestId,
  toAdminEarlyAccessRequestListResponse,
  toEarlyAccessHttpError,
  toEarlyAccessProfileResponse,
  toEarlyAccessSettingsResponse,
} from './early-access.mapper.js';
import {
  ADMIN_EARLY_ACCESS_REQUEST_LIST_RESPONSE_OPENAPI,
  adminEarlyAccessRequestQuerySchema,
  CREATE_EARLY_ACCESS_PROFILE_OPENAPI,
  createEarlyAccessProfileSchema,
  EARLY_ACCESS_PROFILE_LIST_RESPONSE_OPENAPI,
  EARLY_ACCESS_PROFILE_RESPONSE_OPENAPI,
  EARLY_ACCESS_SETTINGS_RESPONSE_OPENAPI,
  UPDATE_EARLY_ACCESS_SETTINGS_OPENAPI,
  updateEarlyAccessSettingsSchema,
} from './early-access.schemas.js';
import type {
  AdminEarlyAccessRequestListResponse,
  AdminEarlyAccessRequestQuery,
  CreateEarlyAccessProfileBody,
  EarlyAccessProfileListResponse,
  EarlyAccessProfileResponse,
  EarlyAccessSettingsResponse,
  UpdateEarlyAccessSettingsBody,
} from './early-access.types.js';

// Instance configuration of the early access flow, and its requests: a new instance starts empty.
@AdminRoute(ADMIN_AREAS.content)
@Controller('admin/early-access')
export class EarlyAccessAdminController {
  constructor(
    @Inject(AddEarlyAccessProfile) private readonly addProfile: AddEarlyAccessProfile,
    @Inject(ListEarlyAccessProfiles) private readonly listProfiles: ListEarlyAccessProfiles,
    @Inject(RemoveEarlyAccessProfile) private readonly removeProfile: RemoveEarlyAccessProfile,
    @Inject(GetEarlyAccessSettings) private readonly getSettings: GetEarlyAccessSettings,
    @Inject(UpdateEarlyAccessSettings) private readonly updateSettings: UpdateEarlyAccessSettings,
    @Inject(ListEarlyAccessRequests) private readonly listRequests: ListEarlyAccessRequests,
    @Inject(InviteEarlyAccessRequest) private readonly inviteRequest: InviteEarlyAccessRequest,
    @Inject(DeclineEarlyAccessRequest) private readonly declineRequest: DeclineEarlyAccessRequest,
    @Inject(DeleteEarlyAccessRequest) private readonly deleteRequest: DeleteEarlyAccessRequest,
  ) {}

  @Get('requests')
  @ApiOperation({
    summary: 'Early access requests, newest first',
    description:
      'With the answers given on the landing, the referral code and how many requests it brought.',
  })
  @ApiQueryParams(adminEarlyAccessRequestQuerySchema)
  @ApiResponse({ status: 200, schema: ADMIN_EARLY_ACCESS_REQUEST_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async requests(
    @Query(new ZodValidationPipe(adminEarlyAccessRequestQuerySchema))
    query: AdminEarlyAccessRequestQuery,
  ): Promise<AdminEarlyAccessRequestListResponse> {
    return toAdminEarlyAccessRequestListResponse(
      await this.listRequests.execute({
        status: query.status,
        profile: query.profile,
        before: query.cursor,
        limit: query.limit ?? EARLY_ACCESS_REQUEST_LIST_LIMITS.default,
      }),
    );
  }

  @Post('requests/:id/invite')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Invite an early access request',
    description:
      "Lets the address in: the request becomes `invited`, the account with this email gets `GRANTED` access (now, or when it signs up), and the address is emailed the settings' `signUpUrl`. Inviting again resends the email. Needs `signUpUrl` in the early access settings (409 otherwise).",
  })
  @ApiParam({ name: 'id', example: EARLY_ACCESS_REQUEST_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Address invited and email queued.' })
  @ApiErrorResponses(401, 404, 409)
  async invite(@Param('id') id: string): Promise<void> {
    if (!isEarlyAccessRequestId(id)) {
      throw earlyAccessRequestNotFound();
    }
    try {
      await this.inviteRequest.execute({ requestId: id });
    } catch (error) {
      throw toEarlyAccessHttpError(error);
    }
  }

  @Post('requests/:id/decline')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Decline an early access request',
    description:
      'Turns the request down (`declined`): nothing is sent to the address, and the public form says nothing about it. It may still be invited later. An invited request already gave access: 409 `EARLY_ACCESS_REQUEST_ALREADY_INVITED`.',
  })
  @ApiParam({ name: 'id', example: EARLY_ACCESS_REQUEST_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Request declined.' })
  @ApiErrorResponses(401, 404, 409)
  async decline(@Param('id') id: string): Promise<void> {
    if (!isEarlyAccessRequestId(id)) {
      throw earlyAccessRequestNotFound();
    }
    try {
      await this.declineRequest.execute({ requestId: id });
    } catch (error) {
      throw toEarlyAccessHttpError(error);
    }
  }

  @Delete('requests/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete an early access request',
    description:
      'Erases the request and the personal data it holds (address, idea, blocker), e.g. at the person’s demand. The address may ask again as a new request. An access already granted to an account stays: revoke it on the account.',
  })
  @ApiParam({ name: 'id', example: EARLY_ACCESS_REQUEST_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Request deleted.' })
  @ApiErrorResponses(401, 404)
  async remove(@Param('id') id: string): Promise<void> {
    if (!isEarlyAccessRequestId(id)) {
      throw earlyAccessRequestNotFound();
    }
    try {
      await this.deleteRequest.execute({ requestId: id });
    } catch (error) {
      throw toEarlyAccessHttpError(error);
    }
  }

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
