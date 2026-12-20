import { Controller, Get, Header, Inject, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorResponses, PublicRoute } from '@pilo/http';
import type { Response } from 'express';
import { OrganizationLogos } from '../../application/organization-logos.js';
import { LOGO_CONTENT_TYPES } from '../../domain/organizations.constants.js';
import { LOGO_RESPONSE_HEADERS, ORGANIZATION_LOGO_ID_EXAMPLE } from './organizations.constants.js';
import { toOrganizationsHttpError } from './organizations.mapper.js';

// Uploaded logos, public (ADR-026 § 3): an image tag sends no credential, so the route names no
// application and finds the logo by its random id. An address never changes content.
@ApiTags('Organization logos')
@PublicRoute()
@Controller('organization-logos')
export class OrganizationLogosController {
  constructor(@Inject(OrganizationLogos) private readonly logos: OrganizationLogos) {}

  @Get(':logoId')
  @ApiOperation({
    operationId: 'organizations.getLogo',
    summary: 'An uploaded organization logo, public',
    description:
      'The address an organization’s `logoUrl` gives for an uploaded image: no credential, cached for good. An unknown id, a removed logo and a deleted organization’s answer the same `404`.',
  })
  @ApiParam({ name: 'logoId', type: String, example: ORGANIZATION_LOGO_ID_EXAMPLE })
  @ApiResponse({
    status: 200,
    content: Object.fromEntries(
      LOGO_CONTENT_TYPES.map((type) => [type, { schema: { type: 'string', format: 'binary' } }]),
    ),
  })
  @ApiErrorResponses(404)
  @Header('X-Content-Type-Options', LOGO_RESPONSE_HEADERS.contentTypeOptions)
  async logo(@Param('logoId') logoId: string, @Res() response: Response): Promise<void> {
    try {
      const logo = await this.logos.read(logoId);
      response
        .status(200)
        .set({
          'Content-Type': logo.contentType,
          'Content-Security-Policy': LOGO_RESPONSE_HEADERS.contentSecurityPolicy,
          'Cross-Origin-Resource-Policy': LOGO_RESPONSE_HEADERS.crossOriginResourcePolicy,
          'Cache-Control': LOGO_RESPONSE_HEADERS.cacheControl,
          ETag: `"${logo.digest}"`,
        })
        .end(logo.bytes);
    } catch (error) {
      throw toOrganizationsHttpError(error);
    }
  }
}
