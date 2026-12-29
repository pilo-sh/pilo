import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AUDIT_EVENTS } from '@pilo/audit';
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
} from '@pilo/http';
import { CreateApiKey } from '../../application/create-api-key.js';
import { ListApiKeys } from '../../application/list-api-keys.js';
import { RevokeApiKey } from '../../application/revoke-api-key.js';
import { UpdateApiKey } from '../../application/update-api-key.js';
import {
  ApiKeyInvalidError,
  ApiKeyNotFoundError,
  ApiKeyRevokedError,
  ApiKeyScopeNotGrantableError,
  ApiKeyScopeUnknownError,
} from '../../domain/errors.js';
import { API_KEY_ERROR_CODES, API_KEY_ID_EXAMPLE } from './api-keys.constants.js';
import { toApiKeyResponse } from './api-keys.mapper.js';
import {
  API_KEY_LIST_RESPONSE_OPENAPI,
  API_KEY_RESPONSE_OPENAPI,
  CREATE_API_KEY_OPENAPI,
  CREATED_API_KEY_RESPONSE_OPENAPI,
  UPDATE_API_KEY_OPENAPI,
  createApiKeySchema,
  updateApiKeySchema,
} from './api-keys.schemas.js';
import type {
  ApiKeyListResponse,
  ApiKeyResponse,
  CreateApiKeyBody,
  CreatedApiKeyResponse,
  UpdateApiKeyBody,
} from './api-keys.types.js';

function mapDomainError(error: unknown): unknown {
  if (error instanceof ApiKeyNotFoundError) {
    return new HttpError(404, API_KEY_ERROR_CODES.notFound, 'API key not found');
  }
  if (error instanceof ApiKeyRevokedError) {
    return new HttpError(409, API_KEY_ERROR_CODES.revoked, error.message);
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
    @Inject(UpdateApiKey) private readonly updateApiKey: UpdateApiKey,
    @Inject(RevokeApiKey) private readonly revokeApiKey: RevokeApiKey,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create an API key for the runtime API',
    description:
      'The `secret` is returned only in this response; only its hash is stored. Each requested scope must be delegable by the admin credential (the role of the signed-in admin, or the admin secret), otherwise `403 INSUFFICIENT_SCOPE`. A data scope (`data.<collection>.read|write`, ADR-014) also needs an existing, non-deprecated collection of the instance, otherwise `400 INVALID_REQUEST`.',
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

  @Patch(':id')
  @ApiOperation({
    summary: 'Rename an API key or change its scopes',
    description:
      'The secret, the prefix and the expiry stay: the application keeps its key and it holds the new scopes from its next request. `scopes` replaces the whole list, under the rules of creation: each scope delegable by the admin credential (`403 INSUFFICIENT_SCOPE`), each data scope naming a usable collection (`400 INVALID_REQUEST`). A revoked key never changes (`409 API_KEY_REVOKED`).',
  })
  @ApiParam({ name: 'id', example: API_KEY_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_API_KEY_OPENAPI })
  @ApiResponse({ status: 200, description: 'Key changed.', schema: API_KEY_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateApiKeySchema)) body: UpdateApiKeyBody,
    @GrantableRuntimeScopes() grants: RuntimeGrants,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<ApiKeyResponse> {
    // A delegation changed in place: audited like a creation, with what the key held before.
    audit.event(AUDIT_EVENTS.apiKeyUpdated);
    audit.details({
      apiKeyId: id,
      ...(body.name === undefined ? {} : { name: body.name }),
      ...(body.scopes === undefined
        ? {}
        : {
            requestedScopes: body.scopes,
            delegableScopes: grants.scopes,
            ...(grants.everyDataScope ? { delegatesEveryDataScope: true } : {}),
          }),
    });
    try {
      const { apiKey, previousScopes } = await this.updateApiKey.execute({
        id,
        name: body.name,
        scopes: body.scopes,
        grantableScopes: grants.scopes,
        everyDataScope: grants.everyDataScope,
      });
      if (body.scopes !== undefined) {
        audit.details({ previousScopes, grantedScopes: apiKey.toState().scopes });
      }
      return toApiKeyResponse(apiKey);
    } catch (error) {
      throw mapDomainError(error);
    }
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
