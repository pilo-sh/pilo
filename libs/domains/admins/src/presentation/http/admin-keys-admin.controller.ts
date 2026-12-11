import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import {
  ADMIN_AREAS,
  AdminRoute,
  AdminSessionOnly,
  ApiErrorResponses,
  type AuditTrail,
  AuditTrailOf,
  ConsoleAdmin,
  type ConsoleAdminIdentity,
  HeldAdminScopes,
  ZodValidationPipe,
} from '@pilo/http';
import { CreateAdminKey } from '../../application/create-admin-key.js';
import { ListAdminKeys } from '../../application/list-admin-keys.js';
import { RevokeAdminKey } from '../../application/revoke-admin-key.js';
import { adminKeyScopesOf } from './admin-key-scopes.js';
import { ADMIN_AUDIT_EVENTS, ADMIN_KEY_ID_EXAMPLE, NO_STORE } from './admins.constants.js';
import {
  toAdminKeyResponse,
  toAdminsHttpError,
  toListedAdminKeyResponse,
} from './admins.mapper.js';
import {
  ADMIN_KEY_LIST_RESPONSE_OPENAPI,
  CREATE_ADMIN_KEY_OPENAPI,
  CREATED_ADMIN_KEY_RESPONSE_OPENAPI,
  createAdminKeySchema,
} from './admins.schemas.js';
import type {
  AdminKeyListResponse,
  CreateAdminKeyBody,
  CreatedAdminKeyResponse,
} from './admins.types.js';

// The application's admin API keys (ADR-024): bearer credentials of the admin API for one
// application, for tools, scripts and CI. A console session alone creates, lists and revokes them
// (AdminSessionOnly): no bearer credential, an admin key above all, ever makes or unmakes one. The
// scopes are owners' and admins' (`admin.admin-keys.*`), on a self-hosted instance and on an
// operated one alike.
@AdminRoute(ADMIN_AREAS.adminKeys)
@Controller('admin/admin-keys')
export class AdminKeysAdminController {
  constructor(
    @Inject(CreateAdminKey) private readonly createAdminKey: CreateAdminKey,
    @Inject(ListAdminKeys) private readonly listAdminKeys: ListAdminKeys,
    @Inject(RevokeAdminKey) private readonly revokeAdminKey: RevokeAdminKey,
  ) {}

  @Post()
  @HttpCode(201)
  @AdminSessionOnly()
  @Header('Cache-Control', NO_STORE)
  @ApiOperation({
    summary: 'Create an admin API key for the application',
    description:
      'With a console session only. The `secret` (`pak_…`) is returned only in this response; only its hash is stored. Each requested scope must be one your role in the application holds, otherwise `403 INSUFFICIENT_SCOPE` and nothing is created; without `scopes`, the key holds the read scopes your role holds. The key is accepted as `Authorization: Bearer` on the admin routes of this application only, and at each request it may use only its scopes that your role then holds: it stops working when you lose every role in the application.',
  })
  @ApiBody({ schema: CREATE_ADMIN_KEY_OPENAPI })
  @ApiResponse({
    status: 201,
    description: 'Key created.',
    schema: CREATED_ADMIN_KEY_RESPONSE_OPENAPI,
  })
  @ApiErrorResponses(400, 401, 403)
  async create(
    @Body(new ZodValidationPipe(createAdminKeySchema)) body: CreateAdminKeyBody,
    @ConsoleAdmin() admin: ConsoleAdminIdentity,
    @HeldAdminScopes() held: string[],
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<CreatedAdminKeyResponse> {
    const grantableScopes = adminKeyScopesOf(held);
    audit.event(ADMIN_AUDIT_EVENTS.keyCreated);
    audit.details({
      requestedScopes: body.scopes ?? null,
      grantableScopes,
      expiresAt: body.expiresAt ?? null,
    });
    try {
      const { adminKey, secret } = await this.createAdminKey.execute({
        name: body.name,
        scopes: body.scopes,
        expiresAt: body.expiresAt === undefined ? null : new Date(body.expiresAt),
        createdBy: admin.id,
        grantableScopes,
      });
      const { id, prefix, scopes } = adminKey.toState();
      audit.details({ adminKeyId: id, prefix, grantedScopes: scopes });
      const creator = { id: admin.id, email: admin.email, name: admin.name };
      return {
        ...toAdminKeyResponse(adminKey, creator, grantableScopes, new Date()),
        secret,
      };
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Get()
  @AdminSessionOnly()
  @ApiOperation({
    summary: "List the application's admin API keys, newest first (revoked keys included)",
    description:
      "With a console session only. Never a secret. Each key says what it may use now (`usableScopes`, its scopes within its creator's role now) and whether it is usable (`status`).",
  })
  @ApiResponse({ status: 200, schema: ADMIN_KEY_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async list(): Promise<AdminKeyListResponse> {
    const now = new Date();
    return {
      items: (await this.listAdminKeys.execute()).map((listed) =>
        toListedAdminKeyResponse(listed, now),
      ),
    };
  }

  @Delete(':id')
  @HttpCode(204)
  @AdminSessionOnly()
  @ApiOperation({
    summary: 'Revoke an admin API key',
    description:
      'With a console session only. Immediate and irreversible, whoever created the key. It stays listed with its revocation date. A key of another application answers `404 ADMIN_KEY_NOT_FOUND`, like an unknown one.',
  })
  @ApiParam({ name: 'id', example: ADMIN_KEY_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Key revoked.' })
  @ApiErrorResponses(401, 404)
  async revoke(@Param('id') id: string, @AuditTrailOf() audit: AuditTrail): Promise<void> {
    audit.event(ADMIN_AUDIT_EVENTS.keyRevoked);
    audit.details({ adminKeyId: id });
    try {
      await this.revokeAdminKey.execute({ id });
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }
}
