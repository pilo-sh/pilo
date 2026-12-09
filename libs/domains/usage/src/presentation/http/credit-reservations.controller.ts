import { Body, Controller, Get, HttpCode, Inject, Param, Post, Res } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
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
import { GetReservation } from '../../application/get-reservation.js';
import { IDEMPOTENCY_KEY_MAX_LENGTH } from '../../domain/usage.constants.js';
import { ReleaseReservation } from '../../application/release-reservation.js';
import { ReserveCredits } from '../../application/reserve-credits.js';
import { SettleReservation } from '../../application/settle-reservation.js';
import {
  ORGANIZATION_ID_EXAMPLE,
  RESERVATION_ID_EXAMPLE,
  USAGE_ERROR_CODES,
} from './usage.constants.js';
import { assertOrganizationId, toReservationResponse, toUsageHttpError } from './usage.mapper.js';
import {
  RESERVATION_RESPONSE_OPENAPI,
  RESERVE_CREDITS_OPENAPI,
  reserveCreditsSchema,
} from './usage.schemas.js';
import type { ReservationResponse, ReserveCreditsBody } from './usage.types.js';

// Authorizes an operation before it runs, machine to machine (docs/USAGE.md → Réservations).
// A reservation belongs to the usage source of the API key that created it.
@ApiTags('Usage')
@RuntimeRoute(RUNTIME_AREAS.usage)
@Controller('organizations/:organizationId/credit-reservations')
export class CreditReservationsController {
  constructor(
    @Inject(ReserveCredits) private readonly reserveCredits: ReserveCredits,
    @Inject(GetReservation) private readonly getReservation: GetReservation,
    @Inject(SettleReservation) private readonly settleReservation: SettleReservation,
    @Inject(ReleaseReservation) private readonly releaseReservation: ReleaseReservation,
  ) {}

  @Post()
  @ApiOperation({
    operationId: 'usage.reserveCredits',
    summary: 'Reserve credits before an operation',
    description:
      'Atomic: concurrent calls never reserve the same credits. A reservation holds part of the reservable capacity (available credits minus pending reservations, plus the debt limit under `ALLOW_DEBT`); it writes nothing to the ledger. Same idempotency key and content: 200 with the reservation; different content: `RESERVATION_CONFLICT`.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiIdempotencyKeyHeader('idempotencyKey')
  @ApiBody({ schema: RESERVE_CREDITS_OPENAPI })
  @ApiResponse({ status: 201, description: 'Reserved.', schema: RESERVATION_RESPONSE_OPENAPI })
  @ApiResponse({
    status: 200,
    description: 'Already reserved.',
    schema: RESERVATION_RESPONSE_OPENAPI,
  })
  @ApiErrorCodes({
    400: [USAGE_ERROR_CODES.invalidRequest],
    401: [],
    402: [USAGE_ERROR_CODES.insufficientCredits],
    403: [USAGE_ERROR_CODES.sourceForbidden],
    404: [USAGE_ERROR_CODES.organizationNotFound],
    409: [USAGE_ERROR_CODES.reservationConflict],
    422: [USAGE_ERROR_CODES.creditLimitExceeded, USAGE_ERROR_CODES.unknownSource],
  })
  async reserve(
    @AuthenticatedApiKeyId() apiKeyId: string,
    @Param('organizationId') organizationId: string,
    @Body(new ZodValidationPipe(reserveCreditsSchema)) body: ReserveCreditsBody,
    @IdempotencyKey() header: string | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ReservationResponse> {
    assertOrganizationId(organizationId);
    const idempotencyKey = idempotencyKeyOf(
      header,
      body.idempotencyKey,
      'idempotencyKey',
      IDEMPOTENCY_KEY_MAX_LENGTH,
    );
    try {
      const result = await this.reserveCredits.execute({
        ...body,
        idempotencyKey,
        apiKeyId,
        organizationId,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      });
      response.status(result.created ? 201 : 200);
      return toReservationResponse(result.reservation);
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Get(':reservationId')
  @ApiOperation({ operationId: 'usage.getReservation', summary: 'A reservation of this source' })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'reservationId', type: String, example: RESERVATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: RESERVATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [],
    403: [USAGE_ERROR_CODES.sourceForbidden],
    404: [USAGE_ERROR_CODES.organizationNotFound, USAGE_ERROR_CODES.reservationNotFound],
  })
  async show(
    @AuthenticatedApiKeyId() apiKeyId: string,
    @Param('organizationId') organizationId: string,
    @Param('reservationId') reservationId: string,
  ): Promise<ReservationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toReservationResponse(
        await this.getReservation.execute({ apiKeyId, organizationId, reservationId }),
      );
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Post(':reservationId/settle')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'usage.settleReservation',
    summary: 'Settle a reservation: the operation is over',
    description:
      'Final: the usage events attributed to the reservation are its real consumption (any overspending already became debt), the rest is freed, and no new event may name it. Idempotent. A released or expired reservation: `RESERVATION_CLOSED`.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'reservationId', type: String, example: RESERVATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: RESERVATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [],
    403: [USAGE_ERROR_CODES.sourceForbidden],
    404: [USAGE_ERROR_CODES.organizationNotFound, USAGE_ERROR_CODES.reservationNotFound],
    409: [USAGE_ERROR_CODES.reservationClosed],
  })
  async settle(
    @AuthenticatedApiKeyId() apiKeyId: string,
    @Param('organizationId') organizationId: string,
    @Param('reservationId') reservationId: string,
  ): Promise<ReservationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toReservationResponse(
        await this.settleReservation.execute({ apiKeyId, organizationId, reservationId }),
      );
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Post(':reservationId/release')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'usage.releaseReservation',
    summary: 'Release a reservation: the operation is canceled',
    description:
      'The rest is freed; usage events already attributed stay recorded. Idempotent. A settled or expired reservation: `RESERVATION_CLOSED`.',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiParam({ name: 'reservationId', type: String, example: RESERVATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: RESERVATION_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [],
    403: [USAGE_ERROR_CODES.sourceForbidden],
    404: [USAGE_ERROR_CODES.organizationNotFound, USAGE_ERROR_CODES.reservationNotFound],
    409: [USAGE_ERROR_CODES.reservationClosed],
  })
  async release(
    @AuthenticatedApiKeyId() apiKeyId: string,
    @Param('organizationId') organizationId: string,
    @Param('reservationId') reservationId: string,
  ): Promise<ReservationResponse> {
    assertOrganizationId(organizationId);
    try {
      return toReservationResponse(
        await this.releaseReservation.execute({ apiKeyId, organizationId, reservationId }),
      );
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }
}
