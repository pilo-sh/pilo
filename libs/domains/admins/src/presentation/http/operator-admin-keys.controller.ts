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
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  type AuditTrail,
  AuditTrailOf,
  OperatorRoute,
  ZodValidationPipe,
} from '@pilo/http';
import { ListPrincipalAdminKeys } from '../../application/list-principal-admin-keys.js';
import { MakePrincipalAdminKey } from '../../application/make-principal-admin-key.js';
import { RevokePrincipalAdminKey } from '../../application/revoke-principal-admin-key.js';
import {
  ADMIN_AUDIT_EVENTS,
  ADMIN_KEY_ID_EXAMPLE,
  APPLICATION_ID_EXAMPLE,
  EXTERNAL_ID_EXAMPLE,
  NO_STORE,
} from './admins.constants.js';
import {
  toAdminKeyResponse,
  toAdminsHttpError,
  toPrincipalAdminKeyResponse,
} from './admins.mapper.js';
import {
  applicationIdSchema,
  externalIdSchema,
  MADE_PRINCIPAL_ADMIN_KEY_RESPONSE_OPENAPI,
  MAKE_PRINCIPAL_ADMIN_KEY_OPENAPI,
  makePrincipalAdminKeySchema,
  PRINCIPAL_ADMIN_KEY_LIST_RESPONSE_OPENAPI,
} from './admins.schemas.js';
import type {
  MadePrincipalAdminKeyResponse,
  MakePrincipalAdminKeyBody,
  PrincipalAdminKeyListResponse,
} from './admins.types.js';

// Admin API keys the operator makes for a person it manages (ADR-030): on the operator's side the
// person connects a tool (an AI agent) to one of their applications, and the tool acts with a key
// of theirs, bounded by their role at each request (ADR-024). The operator makes, lists and
// revokes the keys it made, never another; it never acts with one. Audited like the console's,
// with the operator as the actor and never a secret.
@OperatorRoute()
@ApiTags('Operator')
@Controller('operator')
export class OperatorAdminKeysController {
  constructor(
    @Inject(MakePrincipalAdminKey) private readonly makeKey: MakePrincipalAdminKey,
    @Inject(ListPrincipalAdminKeys) private readonly listKeys: ListPrincipalAdminKeys,
    @Inject(RevokePrincipalAdminKey) private readonly revokeKey: RevokePrincipalAdminKey,
  ) {}

  @Post('applications/:applicationId/principals/:externalId/admin-keys')
  @HttpCode(201)
  @Header('Cache-Control', NO_STORE)
  @ApiOperation({
    summary: 'Make an admin API key for a person, in an application they administer',
    description:
      "Once the person authorized it on the operator's side (connecting an AI agent, for example). The key is theirs, exactly as if they had created it in the console: each requested scope must be one their role in the application holds (otherwise `403 INSUFFICIENT_SCOPE`), at each request it may use only those their role then holds, and it is listed and revocable in the console. `grantId` is spent once per application: a second request with it answers `409 ADMIN_KEY_GRANT_TAKEN` and makes nothing. `404 PRINCIPAL_NOT_FOUND` for a person the instance does not know, `404 APPLICATION_NOT_FOUND` for an application they do not administer. The `secret` is returned only in this response.",
  })
  @ApiParam({ name: 'applicationId', example: APPLICATION_ID_EXAMPLE })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiBody({ schema: MAKE_PRINCIPAL_ADMIN_KEY_OPENAPI })
  @ApiResponse({ status: 201, schema: MADE_PRINCIPAL_ADMIN_KEY_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async make(
    @Param('applicationId', new ZodValidationPipe(applicationIdSchema)) applicationId: string,
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @Body(new ZodValidationPipe(makePrincipalAdminKeySchema)) body: MakePrincipalAdminKeyBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<MadePrincipalAdminKeyResponse> {
    audit.event(ADMIN_AUDIT_EVENTS.keyCreated);
    audit.details({
      applicationId,
      externalId,
      grantId: body.grantId,
      requestedScopes: body.scopes ?? null,
      expiresAt: body.expiresAt ?? null,
    });
    try {
      const made = await this.makeKey.execute({
        applicationId,
        externalId,
        name: body.name,
        scopes: body.scopes,
        grantId: body.grantId,
        expiresAt: body.expiresAt === undefined ? null : new Date(body.expiresAt),
      });
      const { id, prefix, scopes, grantId } = made.adminKey.toState();
      audit.details({
        adminId: made.creator.id,
        adminKeyId: id,
        prefix,
        grantableScopes: made.grantableScopes,
        grantedScopes: scopes,
      });
      return {
        ...toAdminKeyResponse(made.adminKey, made.creator, made.grantableScopes, new Date()),
        applicationId: made.applicationId,
        grantId,
        secret: made.secret,
      };
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Get('principals/:externalId/admin-keys')
  @ApiOperation({
    summary: 'List the admin API keys made for a person',
    description:
      'The keys the operator made for them, in each application they administer now, revoked ones included; never a secret, nor a key created in the console. Each says what it may use now (`usableScopes`) and whether it is usable (`status`). Empty for a person the instance does not know.',
  })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PRINCIPAL_ADMIN_KEY_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401)
  async list(
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<PrincipalAdminKeyListResponse> {
    audit.details({ externalId });
    try {
      const now = new Date();
      return {
        items: (await this.listKeys.execute(externalId)).map((listed) =>
          toPrincipalAdminKeyResponse(listed, now),
        ),
      };
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Delete('applications/:applicationId/admin-keys/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Revoke an admin API key the operator made',
    description:
      'Immediate and irreversible; the key stays listed with its revocation date. A key created in the console, of another application or unknown answers `404 ADMIN_KEY_NOT_FOUND`.',
  })
  @ApiParam({ name: 'applicationId', example: APPLICATION_ID_EXAMPLE })
  @ApiParam({ name: 'id', example: ADMIN_KEY_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Key revoked.' })
  @ApiErrorResponses(400, 401, 404)
  async revoke(
    @Param('applicationId', new ZodValidationPipe(applicationIdSchema)) applicationId: string,
    @Param('id') id: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<void> {
    audit.event(ADMIN_AUDIT_EVENTS.keyRevoked);
    audit.details({ applicationId, adminKeyId: id });
    try {
      await this.revokeKey.execute({ applicationId, id });
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }
}
