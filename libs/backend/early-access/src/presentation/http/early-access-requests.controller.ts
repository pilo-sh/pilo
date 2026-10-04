import { Body, Controller, HttpCode, Inject, Param, Patch, Post, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { ID_PATTERN } from '@pilo-platform/ids';
import {
  ApiClientIpHeader,
  ApiErrorResponses,
  ClientIp,
  HttpError,
  toOpenApiSchema,
  ZodValidationPipe,
} from '@pilo-platform/http';
import { DescribeEarlyAccessProject } from '../../application/describe-early-access-project.js';
import { RequestEarlyAccess } from '../../application/request-early-access.js';
import {
  EarlyAccessRequestInvalidError,
  EarlyAccessRequestNotFoundError,
} from '../../domain/errors.js';
import {
  createEarlyAccessRequestSchema,
  describeEarlyAccessProjectSchema,
  type EarlyAccessRequestResponse,
  earlyAccessRequestResponseSchema,
  toResponse,
} from './early-access.dto.js';

const responseSchema = toOpenApiSchema(earlyAccessRequestResponseSchema);

function notFound(): HttpError {
  return new HttpError(404, 'EARLY_ACCESS_REQUEST_NOT_FOUND', 'Early access request not found');
}

function mapDomainError(error: unknown): unknown {
  if (error instanceof EarlyAccessRequestNotFoundError) {
    return notFound();
  }
  if (error instanceof EarlyAccessRequestInvalidError) {
    return new HttpError(400, 'INVALID_REQUEST', error.message);
  }
  return error;
}

@ApiTags('Early access')
@ApiBearerAuth()
@Controller('early-access-requests')
export class EarlyAccessRequestsController {
  constructor(
    @Inject(RequestEarlyAccess) private readonly requestEarlyAccess: RequestEarlyAccess,
    @Inject(DescribeEarlyAccessProject)
    private readonly describeProject: DescribeEarlyAccessProject,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Request early access from the public landing',
    description:
      'Public, without an account. One request per address: asking again returns the same request and personal referral code (200) instead of creating one (201).',
  })
  @ApiClientIpHeader()
  @ApiBody({ schema: toOpenApiSchema(createEarlyAccessRequestSchema, 'input') })
  @ApiResponse({ status: 201, description: 'Request created.', schema: responseSchema })
  @ApiResponse({
    status: 200,
    description: 'The address had already asked.',
    schema: responseSchema,
  })
  @ApiErrorResponses(400, 401, 429)
  async create(
    @Body(new ZodValidationPipe(createEarlyAccessRequestSchema))
    body: z.output<typeof createEarlyAccessRequestSchema>,
    @ClientIp() clientIp: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<EarlyAccessRequestResponse> {
    try {
      const { request, created } = await this.requestEarlyAccess.execute({ ...body, clientIp });
      response.status(created ? 201 : 200);
      return toResponse(request);
    } catch (error) {
      throw mapDomainError(error);
    }
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Add the idea and blocker told in the landing chat',
    description: 'Fields omitted are left unchanged; at least one is required.',
  })
  @ApiParam({ name: 'id', example: 'ear_01jbz3k6w0q8m2v4t6y8a0c2e4' })
  @ApiClientIpHeader()
  @ApiBody({ schema: toOpenApiSchema(describeEarlyAccessProjectSchema, 'input') })
  @ApiResponse({ status: 200, description: 'Request updated.', schema: responseSchema })
  @ApiErrorResponses(400, 401, 404, 429)
  async describe(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(describeEarlyAccessProjectSchema))
    body: z.output<typeof describeEarlyAccessProjectSchema>,
    @ClientIp() clientIp: string,
  ): Promise<EarlyAccessRequestResponse> {
    if (!ID_PATTERN.test(id) || !id.startsWith('ear_')) {
      throw notFound();
    }
    try {
      return toResponse(await this.describeProject.execute({ requestId: id, ...body, clientIp }));
    } catch (error) {
      throw mapDomainError(error);
    }
  }
}
