import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AUDIT_EVENTS } from '@pilo-platform/audit';
import {
  AdminRoute,
  ApiErrorResponses,
  HttpError,
  ZodValidationPipe,
  ADMIN_AREAS,
  GrantableRuntimeScopes,
  AuditTrailOf,
  type AuditTrail,
  type RuntimeGrants,
} from '@pilo-platform/http';
import { CreateApiKey } from '../../application/create-api-key.js';
import { ListApiKeys } from '../../application/list-api-keys.js';
import { RevokeApiKey } from '../../application/revoke-api-key.js';
import {
  ApiKeyInvalidError,
  ApiKeyNotFoundError,
  ApiKeyScopeNotGrantableError,
  ApiKeyScopeUnknownError,
} from '../../domain/errors.js';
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
  if (error instanceof ApiKeyScopeNotGrantableError) {
    return new HttpError(403, API_KEY_ERROR_CODES.insufficientScope, error.message);
  }
  if (error instanceof ApiKeyInvalidError || error instanceof ApiKeyScopeUnknownError) {
    return new HttpError(400, API_KEY_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}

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
    description:
      'The `secret` is returned only in this response; only its hash is stored. Each requested scope must be delegable by the admin token: `admin.api-keys.grant.<scope>` (ADR-013), otherwise `403 INSUFFICIENT_SCOPE`. A data scope (`data.<collection>.read|write`, ADR-014) also needs an existing, non-deprecated collection of the instance, otherwise `400 INVALID_REQUEST`.',
  })
  @ApiBody({ schema: CREATE_API_KEY_OPENAPI })
  @ApiResponse({
    status: 201,
    description: 'Key created.',
    schema: CREATED_API_KEY_RESPONSE_OPENAPI,
  })
  @ApiErrorResponses(400, 401, 403)
  async create(
    @Body(new ZodValidationPipe(createApiKeySchema)) body: CreateApiKeyBody,
    @GrantableRuntimeScopes() grants: RuntimeGrants,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<CreatedApiKeyResponse> {
    // A durable delegation from a short authorization (ADR-013 §§ 4, 10): what was asked, what the
    // credential could delegate, and, on success, what the key holds.
    audit.event(AUDIT_EVENTS.apiKeyCreated);
    audit.details({
      requestedScopes: body.scopes,
      delegableScopes: grants.scopes,
      ...(grants.everyDataScope ? { delegatesEveryDataScope: true } : {}),
      expiresAt: body.expiresAt ?? null,
    });
    try {
      const { apiKey, secret } = await this.createApiKey.execute({
        name: body.name,
        scopes: body.scopes,
        expiresAt: body.expiresAt === undefined ? null : new Date(body.expiresAt),
        grantableScopes: grants.scopes,
        everyDataScope: grants.everyDataScope,
      });
      const { id, scopes } = apiKey.toState();
      audit.details({ apiKeyId: id, grantedScopes: scopes });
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
  async revoke(@Param('id') id: string, @AuditTrailOf() audit: AuditTrail): Promise<void> {
    audit.event(AUDIT_EVENTS.apiKeyRevoked);
    audit.details({ apiKeyId: id });
    try {
      await this.revokeApiKey.execute({ id });
    } catch (error) {
      throw mapDomainError(error);
    }
  }
}
