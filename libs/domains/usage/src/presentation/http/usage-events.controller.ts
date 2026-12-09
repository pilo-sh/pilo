import { Body, Controller, Inject, Post, Res } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
  AuthenticatedApiKeyId,
  RuntimeRoute,
  ZodValidationPipe,
  RUNTIME_AREAS,
  ApiErrorCodes,
  ApiIdempotencyKeyHeader,
  IdempotencyKey,
  idempotencyKeyOf,
} from '@pilo/http';
import { RecordUsageEvent } from '../../application/record-usage-event.js';
import { EXTERNAL_ID_MAX_LENGTH } from '../../domain/usage.constants.js';
import { toUsageEventResponse, toUsageHttpError } from './usage.mapper.js';
import { USAGE_ERROR_CODES } from './usage.constants.js';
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
    operationId: 'usage.reportEvent',
    summary: 'Report consumption for an organization',
    description:
      'The source is the one the API key is linked to (`USAGE_SOURCE_FORBIDDEN` otherwise). Rated with the pricing version in force and always recorded (the consumption already happened): credits are taken from the grants expiring first, the rest becomes debt. Same (source, id) and content: 200 with the recorded result; different content: `USAGE_EVENT_CONFLICT`.',
  })
  @ApiIdempotencyKeyHeader('id')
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
  @ApiErrorCodes({
    400: [USAGE_ERROR_CODES.invalidRequest],
    401: [],
    403: [USAGE_ERROR_CODES.sourceForbidden],
    404: [USAGE_ERROR_CODES.organizationNotFound],
    409: [USAGE_ERROR_CODES.reservationClosed, USAGE_ERROR_CODES.eventConflict],
    422: [
      USAGE_ERROR_CODES.creditLimitExceeded,
      USAGE_ERROR_CODES.unknownMeter,
      USAGE_ERROR_CODES.unknownReservation,
      USAGE_ERROR_CODES.unknownSource,
    ],
  })
  async create(
    @AuthenticatedApiKeyId() apiKeyId: string,
    @Body(new ZodValidationPipe(recordUsageSchema)) body: RecordUsageBody,
    @IdempotencyKey() idempotencyKey: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<UsageEventResponse> {
    const id = idempotencyKeyOf(idempotencyKey, body.id, 'id', EXTERNAL_ID_MAX_LENGTH);
    try {
      const result = await this.record.execute({
        ...body,
        id,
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
