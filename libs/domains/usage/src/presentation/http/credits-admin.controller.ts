import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo-platform/http';
import { GetOrganizationCredits } from '../../application/get-organization-credits.js';
import { GrantCredits } from '../../application/grant-credits.js';
import { ListLedger } from '../../application/list-ledger.js';
import { ORGANIZATION_ID_EXAMPLE } from './usage.constants.js';
import {
  assertOrganizationId,
  toCreditsResponse,
  toLedgerResponse,
  toUsageHttpError,
} from './usage.mapper.js';
import {
  CREDITS_RESPONSE_OPENAPI,
  GRANT_CREDITS_OPENAPI,
  grantCreditsSchema,
  LEDGER_RESPONSE_OPENAPI,
  ledgerQuerySchema,
} from './usage.schemas.js';
import type {
  CreditsResponse,
  GrantCreditsBody,
  LedgerQuery,
  LedgerResponse,
} from './usage.types.js';

// An organization's credits seen by the instance's admin.
@ApiTags('Admin · Credits')
@AdminRoute(ADMIN_AREAS.usage)
@Controller('admin/organizations/:id')
export class CreditsAdminController {
  constructor(
    @Inject(GetOrganizationCredits) private readonly credits: GetOrganizationCredits,
    @Inject(GrantCredits) private readonly grantCredits: GrantCredits,
    @Inject(ListLedger) private readonly listLedger: ListLedger,
  ) {}

  @Get('credits')
  @ApiOperation({ summary: "An organization's credits" })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: CREDITS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async show(@Param('id') organizationId: string): Promise<CreditsResponse> {
    assertOrganizationId(organizationId);
    try {
      return toCreditsResponse(await this.credits.execute({ organizationId }));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Post('credit-grants')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Offer credits by hand',
    description:
      'Commercial gesture, early access…, with or without expiry. They repay the debt first.',
  })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiBody({ schema: GRANT_CREDITS_OPENAPI })
  @ApiResponse({ status: 201, schema: CREDITS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async grant(
    @Param('id') organizationId: string,
    @Body(new ZodValidationPipe(grantCreditsSchema)) body: GrantCreditsBody,
  ): Promise<CreditsResponse> {
    assertOrganizationId(organizationId);
    try {
      return toCreditsResponse(
        await this.grantCredits.execute({
          organizationId,
          credits: body.credits,
          reason: body.reason,
          expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        }),
      );
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }

  @Get('ledger')
  @ApiOperation({ summary: "An organization's credit ledger, most recent first (100 per page)" })
  @ApiParam({ name: 'id', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiQuery({ name: 'before', required: false })
  @ApiResponse({ status: 200, schema: LEDGER_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async ledger(
    @Param('id') organizationId: string,
    @Query(new ZodValidationPipe(ledgerQuerySchema)) query: LedgerQuery,
  ): Promise<LedgerResponse> {
    assertOrganizationId(organizationId);
    try {
      return toLedgerResponse(
        await this.listLedger.execute({
          organizationId,
          before: query.before ? new Date(query.before) : undefined,
        }),
      );
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }
}
