import { Controller, Get, Inject, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedApiKeyId, RuntimeRoute, RUNTIME_AREAS, ApiErrorCodes } from '@pilo/http';
import { GetSourceCredits } from '../../application/get-source-credits.js';
import { ORGANIZATION_ID_EXAMPLE, USAGE_ERROR_CODES } from './usage.constants.js';
import { assertOrganizationId, toCreditsResponse, toUsageHttpError } from './usage.mapper.js';
import { CREDITS_RESPONSE_OPENAPI } from './usage.schemas.js';
import type { CreditsResponse } from './usage.types.js';

// An organization's credits for a usage source, machine to machine (#490): the application's
// background tasks read them without a signed-in person.
@ApiTags('Usage')
@RuntimeRoute(RUNTIME_AREAS.usage)
@Controller('organizations/:organizationId/credit-balance')
export class CreditBalanceController {
  constructor(@Inject(GetSourceCredits) private readonly credits: GetSourceCredits) {}

  @Get()
  @ApiOperation({
    operationId: 'usage.getCreditBalance',
    summary: "The organization's credits, for a usage source",
    description:
      'The same view as `usage.getCredits` without a session: available, debt, allowance and use of the current period, included meter quantities. The API key must be linked to an active usage source (`USAGE_SOURCE_FORBIDDEN` otherwise).',
  })
  @ApiParam({ name: 'organizationId', type: String, example: ORGANIZATION_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: CREDITS_RESPONSE_OPENAPI })
  @ApiErrorCodes({
    401: [],
    403: [USAGE_ERROR_CODES.sourceForbidden],
    404: [USAGE_ERROR_CODES.organizationNotFound],
    422: [USAGE_ERROR_CODES.unknownSource],
  })
  async show(
    @AuthenticatedApiKeyId() apiKeyId: string,
    @Param('organizationId') organizationId: string,
  ): Promise<CreditsResponse> {
    assertOrganizationId(organizationId);
    try {
      return toCreditsResponse(await this.credits.execute({ apiKeyId, organizationId }));
    } catch (error) {
      throw toUsageHttpError(error);
    }
  }
}
