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
import { ID_PATTERN } from '@pilo-platform/ids';
import {
  ApiClientIpHeader,
  ApiErrorResponses,
  ClientIp,
  HttpError,
  ZodValidationPipe,
} from '@pilo-platform/http';
import { DescribeEarlyAccessProject } from '../../application/describe-early-access-project.js';
import { RequestEarlyAccess } from '../../application/request-early-access.js';
import { EARLY_ACCESS_REQUEST_ID_PREFIX } from '../../domain/early-access.constants.js';
import {
  EarlyAccessRequestInvalidError,
  EarlyAccessRequestNotFoundError,
} from '../../domain/errors.js';
import {
  EARLY_ACCESS_ERROR_CODES,
  EARLY_ACCESS_REQUEST_ID_EXAMPLE,
} from './early-access.constants.js';
import { toEarlyAccessRequestResponse } from './early-access.mapper.js';
import {
  CREATE_EARLY_ACCESS_REQUEST_OPENAPI,
  createEarlyAccessRequestSchema,
  DESCRIBE_EARLY_ACCESS_PROJECT_OPENAPI,
  describeEarlyAccessProjectSchema,
  EARLY_ACCESS_REQUEST_RESPONSE_OPENAPI,
} from './early-access.schemas.js';
import type {
  CreateEarlyAccessRequestBody,
  DescribeEarlyAccessProjectBody,
  EarlyAccessRequestResponse,
} from './early-access.types.js';

function notFound(): HttpError {
  return new HttpError(404, EARLY_ACCESS_ERROR_CODES.notFound, 'Early access request not found');
}

function mapDomainError(error: unknown): unknown {
  if (error instanceof EarlyAccessRequestNotFoundError) {
    return notFound();
  }
  if (error instanceof EarlyAccessRequestInvalidError) {
    return new HttpError(400, EARLY_ACCESS_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}

function isEarlyAccessRequestId(id: string): boolean {
  return ID_PATTERN.test(id) && id.startsWith(`${EARLY_ACCESS_REQUEST_ID_PREFIX}_`);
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
  @ApiBody({ schema: CREATE_EARLY_ACCESS_REQUEST_OPENAPI })
  @ApiResponse({
    status: 201,
    description: 'Request created.',
    schema: EARLY_ACCESS_REQUEST_RESPONSE_OPENAPI,
  })
  @ApiResponse({
    status: 200,
    description: 'The address had already asked.',
    schema: EARLY_ACCESS_REQUEST_RESPONSE_OPENAPI,
  })
  @ApiErrorResponses(400, 401, 429)
  async create(
    @Body(new ZodValidationPipe(createEarlyAccessRequestSchema)) body: CreateEarlyAccessRequestBody,
    @ClientIp() clientIp: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<EarlyAccessRequestResponse> {
    try {
      const { request, created } = await this.requestEarlyAccess.execute({ ...body, clientIp });
      response.status(created ? 201 : 200);
      return toEarlyAccessRequestResponse(request);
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
  @ApiParam({ name: 'id', example: EARLY_ACCESS_REQUEST_ID_EXAMPLE })
  @ApiClientIpHeader()
  @ApiBody({ schema: DESCRIBE_EARLY_ACCESS_PROJECT_OPENAPI })
  @ApiResponse({
    status: 200,
    description: 'Request updated.',
    schema: EARLY_ACCESS_REQUEST_RESPONSE_OPENAPI,
  })
  @ApiErrorResponses(400, 401, 404, 429)
  async describe(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(describeEarlyAccessProjectSchema))
    body: DescribeEarlyAccessProjectBody,
    @ClientIp() clientIp: string,
  ): Promise<EarlyAccessRequestResponse> {
    if (!isEarlyAccessRequestId(id)) {
      throw notFound();
    }
    try {
      const request = await this.describeProject.execute({ requestId: id, ...body, clientIp });
      return toEarlyAccessRequestResponse(request);
    } catch (error) {
      throw mapDomainError(error);
    }
  }
}
