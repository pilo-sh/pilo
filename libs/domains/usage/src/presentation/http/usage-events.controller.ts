import { Body, Controller, Inject, Post, Res } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  ApiErrorResponses,
  AuthenticatedApiKeyId,
  RuntimeRoute,
  ZodValidationPipe,
  RUNTIME_AREAS,
} from '@pilo-platform/http';
import { RecordUsageEvent } from '../../application/record-usage-event.js';
import { toUsageEventResponse, toUsageHttpError } from './usage.mapper.js';
import {
  RECORD_USAGE_OPENAPI,
  recordUsageSchema,
  USAGE_EVENT_RESPONSE_OPENAPI,
} from './usage.schemas.js';
import type { RecordUsageBody, UsageEventResponse } from './usage.types.js';

// Usage sources report consumption, machine to machine: the API key determines the source.
@ApiTags('Usage')
@RuntimeRoute(RUNTIME_AREAS.usage)
@Controller('usage-events')
export class UsageEventsController {
  constructor(@Inject(RecordUsageEvent) private readonly record: RecordUsageEvent) {}

  @Post()
  @ApiOperation({
    summary: 'Report consumption for an organization',
    description:
      'The source is the one the API key is linked to (`USAGE_SOURCE_FORBIDDEN` otherwise). Rated with the pricing version in force and always recorded (the consumption already happened): credits are taken from the grants expiring first, the rest becomes debt. Same (source, id) and content: 200 with the recorded result; different content: `USAGE_EVENT_CONFLICT`.',
  })
  @ApiBody({ schema: RECORD_USAGE_OPENAPI })
  @ApiResponse({
    status: 201,
    description: 'Event recorded.',
    schema: USAGE_EVENT_RESPONSE_OPENAPI,
  })
  @ApiResponse({
    status: 200,
    description: 'Already recorded.',
    schema: USAGE_EVENT_RESPONSE_OPENAPI,
  })
  @ApiErrorResponses(400, 401, 403, 404, 409, 422)
  async create(
    @AuthenticatedApiKeyId() apiKeyId: string,
    @Body(new ZodValidationPipe(recordUsageSchema)) body: RecordUsageBody,
    @Res({ passthrough: true }) response: Response,
  ): Promise<UsageEventResponse> {
    try {
      const result = await this.record.execute({
        ...body,
        apiKeyId,
        occurredAt: new Date(body.occurredAt),
      });
      response.status(result.created ? 201 : 200);
      return toUsageEventResponse(result);
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }
}
