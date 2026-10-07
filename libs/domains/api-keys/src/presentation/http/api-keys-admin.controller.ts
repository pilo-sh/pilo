import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AdminRoute,
  ApiErrorResponses,
  HttpError,
  ZodValidationPipe,
  ADMIN_AREAS,
} from '@pilo-platform/http';
import { CreateApiKey } from '../../application/create-api-key.js';
import { ListApiKeys } from '../../application/list-api-keys.js';
import { RevokeApiKey } from '../../application/revoke-api-key.js';
import { ApiKeyInvalidError, ApiKeyNotFoundError } from '../../domain/errors.js';
import { API_KEY_ERROR_CODES, API_KEY_ID_EXAMPLE } from './api-keys.constants.js';
import { toApiKeyResponse } from './api-keys.mapper.js';
import {
  API_KEY_LIST_RESPONSE_OPENAPI,
  CREATE_API_KEY_OPENAPI,
  CREATED_API_KEY_RESPONSE_OPENAPI,
  createApiKeySchema,
} from './api-keys.schemas.js';
import type {
  ApiKeyListResponse,
  CreateApiKeyBody,
  CreatedApiKeyResponse,
} from './api-keys.types.js';

function mapDomainError(error: unknown): unknown {
  if (error instanceof ApiKeyNotFoundError) {
    return new HttpError(404, API_KEY_ERROR_CODES.notFound, 'API key not found');
  }
  if (error instanceof ApiKeyInvalidError) {
    return new HttpError(400, API_KEY_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}

@ApiTags('Admin · API keys')
@AdminRoute(ADMIN_AREAS.apiKeys)
@Controller('admin/api-keys')
export class ApiKeysAdminController {
  constructor(
    @Inject(CreateApiKey) private readonly createApiKey: CreateApiKey,
    @Inject(ListApiKeys) private readonly listApiKeys: ListApiKeys,
    @Inject(RevokeApiKey) private readonly revokeApiKey: RevokeApiKey,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create an API key for the runtime API',
    description: 'The `secret` is returned only in this response; only its hash is stored.',
  })
  @ApiBody({ schema: CREATE_API_KEY_OPENAPI })
  @ApiResponse({
    status: 201,
    description: 'Key created.',
    schema: CREATED_API_KEY_RESPONSE_OPENAPI,
  })
  @ApiErrorResponses(400, 401)
  async create(
    @Body(new ZodValidationPipe(createApiKeySchema)) body: CreateApiKeyBody,
  ): Promise<CreatedApiKeyResponse> {
    try {
      const { apiKey, secret } = await this.createApiKey.execute({
        name: body.name,
        scopes: body.scopes,
        expiresAt: body.expiresAt === undefined ? null : new Date(body.expiresAt),
      });
      return { ...toApiKeyResponse(apiKey), secret };
    } catch (error) {
      throw mapDomainError(error);
    }
  }

  @Get()
  @ApiOperation({ summary: 'List the API keys, newest first (revoked keys included)' })
  @ApiResponse({ status: 200, schema: API_KEY_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async list(): Promise<ApiKeyListResponse> {
    return { items: (await this.listApiKeys.execute()).map(toApiKeyResponse) };
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Revoke an API key',
    description: 'Immediate and irreversible. The key stays listed with its revocation date.',
  })
  @ApiParam({ name: 'id', example: API_KEY_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Key revoked.' })
  @ApiErrorResponses(401, 404)
  async revoke(@Param('id') id: string): Promise<void> {
    try {
      await this.revokeApiKey.execute({ id });
    } catch (error) {
      throw mapDomainError(error);
    }
  }
}
