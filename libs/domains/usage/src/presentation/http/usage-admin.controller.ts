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
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo-platform/http';
import { DefineMeter } from '../../application/define-meter.js';
import { GetUsageSettings } from '../../application/get-usage-settings.js';
import { LinkSourceCredential } from '../../application/link-source-credential.js';
import { ListMeters } from '../../application/list-meters.js';
import { ListPricingVersions } from '../../application/list-pricing-versions.js';
import { ListSources } from '../../application/list-sources.js';
import { PublishPricingVersion } from '../../application/publish-pricing-version.js';
import { RegisterSource } from '../../application/register-source.js';
import { UnlinkSourceCredential } from '../../application/unlink-source-credential.js';
import { UpdateMeter } from '../../application/update-meter.js';
import { UpdateSource } from '../../application/update-source.js';
import { UpdateUsageSettings } from '../../application/update-usage-settings.js';
import { API_KEY_ID_EXAMPLE, METER_KEY_EXAMPLE, SOURCE_KEY_EXAMPLE } from './usage.constants.js';
import {
  toMeterResponse,
  toPricingVersionResponse,
  toSourceResponse,
  toUsageHttpError,
  toUsageSettingsResponse,
} from './usage.mapper.js';
import {
  DEFINE_METER_OPENAPI,
  defineMeterSchema,
  METER_LIST_OPENAPI,
  METER_RESPONSE_OPENAPI,
  PRICING_VERSION_LIST_OPENAPI,
  PRICING_VERSION_OPENAPI,
  PUBLISH_PRICING_OPENAPI,
  publishPricingSchema,
  REGISTER_SOURCE_OPENAPI,
  registerSourceSchema,
  SOURCE_LIST_OPENAPI,
  SOURCE_RESPONSE_OPENAPI,
  UPDATE_METER_OPENAPI,
  UPDATE_SOURCE_OPENAPI,
  updateMeterSchema,
  updateSourceSchema,
  USAGE_SETTINGS_OPENAPI,
  USAGE_SETTINGS_RESPONSE_OPENAPI,
  usageSettingsSchema,
} from './usage.schemas.js';
import type {
  DefineMeterBody,
  MeterResponse,
  PricingVersionResponse,
  PublishPricingBody,
  RegisterSourceBody,
  SourceResponse,
  UpdateMeterBody,
  UpdateSourceBody,
  UsageSettingsBody,
  UsageSettingsResponse,
} from './usage.types.js';

// What the instance measures and how it converts it into credits (docs/USAGE.md).
@ApiTags('Admin · Usage')
@AdminRoute(ADMIN_AREAS.usage)
@Controller('admin/usage')
export class UsageAdminController {
  constructor(
    @Inject(DefineMeter) private readonly defineMeter: DefineMeter,
    @Inject(ListMeters) private readonly listMeters: ListMeters,
    @Inject(UpdateMeter) private readonly updateMeter: UpdateMeter,
    @Inject(RegisterSource) private readonly registerSource: RegisterSource,
    @Inject(ListSources) private readonly listSources: ListSources,
    @Inject(UpdateSource) private readonly updateSource: UpdateSource,
    @Inject(LinkSourceCredential) private readonly linkCredential: LinkSourceCredential,
    @Inject(UnlinkSourceCredential) private readonly unlinkCredential: UnlinkSourceCredential,
    @Inject(PublishPricingVersion) private readonly publishPricing: PublishPricingVersion,
    @Inject(ListPricingVersions) private readonly listPricing: ListPricingVersions,
    @Inject(GetUsageSettings) private readonly getSettings: GetUsageSettings,
    @Inject(UpdateUsageSettings) private readonly updateSettings: UpdateUsageSettings,
  ) {}

  @Post('meters')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Declare a meter',
    description: 'A technical dimension your systems measure; it implies no credits.',
  })
  @ApiBody({ schema: DEFINE_METER_OPENAPI })
  @ApiResponse({ status: 201, schema: METER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async createMeter(
    @Body(new ZodValidationPipe(defineMeterSchema)) body: DefineMeterBody,
  ): Promise<MeterResponse> {
    try {
      return toMeterResponse(await this.defineMeter.execute(body));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Get('meters')
  @ApiOperation({ summary: 'List meters' })
  @ApiResponse({ status: 200, schema: METER_LIST_OPENAPI })
  @ApiErrorResponses(401)
  async meters(): Promise<{ items: MeterResponse[] }> {
    return { items: (await this.listMeters.execute()).map(toMeterResponse) };
  }

  @Patch('meters/:key')
  @ApiOperation({ summary: 'Describe or deactivate a meter (meters are never deleted)' })
  @ApiParam({ name: 'key', type: String, example: METER_KEY_EXAMPLE })
  @ApiBody({ schema: UPDATE_METER_OPENAPI })
  @ApiResponse({ status: 200, schema: METER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async changeMeter(
    @Param('key') meterKey: string,
    @Body(new ZodValidationPipe(updateMeterSchema)) body: UpdateMeterBody,
  ): Promise<MeterResponse> {
    try {
      return toMeterResponse(await this.updateMeter.execute({ meterKey, ...body }));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Post('sources')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Register a usage source',
    description:
      'The stable identity of a system reporting usage; event ids are unique per source.',
  })
  @ApiBody({ schema: REGISTER_SOURCE_OPENAPI })
  @ApiResponse({ status: 201, schema: SOURCE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async createSource(
    @Body(new ZodValidationPipe(registerSourceSchema)) body: RegisterSourceBody,
  ): Promise<SourceResponse> {
    try {
      return toSourceResponse(await this.registerSource.execute(body));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Get('sources')
  @ApiOperation({ summary: 'List usage sources' })
  @ApiResponse({ status: 200, schema: SOURCE_LIST_OPENAPI })
  @ApiErrorResponses(401)
  async sources(): Promise<{ items: SourceResponse[] }> {
    return { items: (await this.listSources.execute()).map(toSourceResponse) };
  }

  @Patch('sources/:key')
  @ApiOperation({ summary: 'Rename or deactivate a usage source' })
  @ApiParam({ name: 'key', type: String, example: SOURCE_KEY_EXAMPLE })
  @ApiBody({ schema: UPDATE_SOURCE_OPENAPI })
  @ApiResponse({ status: 200, schema: SOURCE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async changeSource(
    @Param('key') sourceKey: string,
    @Body(new ZodValidationPipe(updateSourceSchema)) body: UpdateSourceBody,
  ): Promise<SourceResponse> {
    try {
      return toSourceResponse(await this.updateSource.execute({ sourceKey, ...body }));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Put('sources/:key/credentials/:apiKeyId')
  @ApiOperation({
    summary: 'Allow an API key to report for a usage source',
    description:
      'The source is the stable identity, the key a rotating credential: link the new key, then revoke the old one. A key reports for one source at most. Idempotent.',
  })
  @ApiParam({ name: 'key', type: String, example: SOURCE_KEY_EXAMPLE })
  @ApiParam({ name: 'apiKeyId', type: String, example: API_KEY_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: SOURCE_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404, 409)
  async link(
    @Param('key') sourceKey: string,
    @Param('apiKeyId') apiKeyId: string,
  ): Promise<SourceResponse> {
    try {
      return toSourceResponse(await this.linkCredential.execute({ sourceKey, apiKeyId }));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Delete('sources/:key/credentials/:apiKeyId')
  @ApiOperation({ summary: 'Withdraw an API key from a usage source' })
  @ApiParam({ name: 'key', type: String, example: SOURCE_KEY_EXAMPLE })
  @ApiParam({ name: 'apiKeyId', type: String, example: API_KEY_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: SOURCE_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async unlink(
    @Param('key') sourceKey: string,
    @Param('apiKeyId') apiKeyId: string,
  ): Promise<SourceResponse> {
    try {
      return toSourceResponse(await this.unlinkCredential.execute({ sourceKey, apiKeyId }));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Post('pricing-versions')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Publish the next pricing version (rating rules)',
    description:
      'In force for events recorded from now on. A rule applies when all its dimensions match; the most specific wins, then the highest priority. Rules that could tie are refused.',
  })
  @ApiBody({ schema: PUBLISH_PRICING_OPENAPI })
  @ApiResponse({ status: 201, schema: PRICING_VERSION_OPENAPI })
  @ApiErrorResponses(400, 401)
  async publish(
    @Body(new ZodValidationPipe(publishPricingSchema)) body: PublishPricingBody,
  ): Promise<PricingVersionResponse> {
    try {
      return toPricingVersionResponse(await this.publishPricing.execute(body));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Get('pricing-versions')
  @ApiOperation({ summary: 'List pricing versions (the last one is in force)' })
  @ApiResponse({ status: 200, schema: PRICING_VERSION_LIST_OPENAPI })
  @ApiErrorResponses(401)
  async pricingVersions(): Promise<{ items: PricingVersionResponse[] }> {
    return { items: (await this.listPricing.execute()).map(toPricingVersionResponse) };
  }

  @Get('settings')
  @ApiOperation({ summary: 'Usage settings: the name of the commercial unit' })
  @ApiResponse({ status: 200, schema: USAGE_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async settings(): Promise<UsageSettingsResponse> {
    return toUsageSettingsResponse(await this.getSettings.execute());
  }

  @Put('settings')
  @ApiOperation({ summary: 'Change the usage settings' })
  @ApiBody({ schema: USAGE_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: USAGE_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async putSettings(
    @Body(new ZodValidationPipe(usageSettingsSchema)) body: UsageSettingsBody,
  ): Promise<UsageSettingsResponse> {
    try {
      return toUsageSettingsResponse(await this.updateSettings.execute(body));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }
}
