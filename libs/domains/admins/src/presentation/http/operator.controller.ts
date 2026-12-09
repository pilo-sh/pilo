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
  Put,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  type AuditTrail,
  AuditTrailOf,
  OperatorRoute,
  ZodValidationPipe,
} from '@pilo/http';
import { CreateApplication } from '../../application/create-application.js';
import { DeleteApplication } from '../../application/delete-application.js';
import { ListPrincipalApplications } from '../../application/list-principal-applications.js';
import { OpenPrincipalSession } from '../../application/open-principal-session.js';
import { RemovePrincipal } from '../../application/remove-principal.js';
import { SetPrincipalRole } from '../../application/set-principal-role.js';
import {
  APPLICATION_ID_EXAMPLE,
  EXTERNAL_ID_EXAMPLE,
  NO_STORE,
  OPERATOR_AUDIT_EVENTS,
} from './admins.constants.js';
import { ApplicationDeletionBlockedError } from '../../domain/errors.js';
import {
  toAdminsHttpError,
  toApplicationDeletionAudit,
  toPrincipalApplicationsResponse,
} from './admins.mapper.js';
import {
  applicationIdSchema,
  CREATE_APPLICATION_OPENAPI,
  createApplicationSchema,
  CREATED_APPLICATION_RESPONSE_OPENAPI,
  externalIdSchema,
  OPENED_PRINCIPAL_SESSION_RESPONSE_OPENAPI,
  PRINCIPAL_APPLICATIONS_RESPONSE_OPENAPI,
  PRINCIPAL_MEMBERSHIP_RESPONSE_OPENAPI,
  SET_PRINCIPAL_ROLE_OPENAPI,
  setPrincipalRoleSchema,
} from './admins.schemas.js';
import type {
  CreateApplicationBody,
  CreatedApplicationResponse,
  OpenedPrincipalSessionResponse,
  PrincipalApplicationsResponse,
  PrincipalMembershipResponse,
  SetPrincipalRoleBody,
} from './admins.types.js';

// The operator API (ADR-022 § 5): what an operator serving several applications from one instance
// does there, with the operator key alone. The routes do not exist on an instance without that key
// (InstanceAuthGuard). Every operation is recorded in the security audit log, never with the
// one-time token it may return.
@OperatorRoute()
@ApiTags('Operator')
@Controller('operator')
export class OperatorController {
  constructor(
    @Inject(CreateApplication) private readonly createApplication: CreateApplication,
    @Inject(DeleteApplication) private readonly deleteApplication: DeleteApplication,
    @Inject(ListPrincipalApplications)
    private readonly listApplications: ListPrincipalApplications,
    @Inject(SetPrincipalRole) private readonly setRole: SetPrincipalRole,
    @Inject(RemovePrincipal) private readonly removePrincipal: RemovePrincipal,
    @Inject(OpenPrincipalSession) private readonly openSession: OpenPrincipalSession,
  ) {}

  @Post('applications')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create an application with its owner',
    description:
      'The application, its own copy of the built-in roles and its owner are created together or not at all. The owner is the person the operator knows as `owner.externalId`, created if the instance does not know them.',
  })
  @ApiBody({ schema: CREATE_APPLICATION_OPENAPI })
  @ApiResponse({ status: 201, schema: CREATED_APPLICATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409, 422)
  async create(
    @Body(new ZodValidationPipe(createApplicationSchema)) body: CreateApplicationBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<CreatedApplicationResponse> {
    audit.event(OPERATOR_AUDIT_EVENTS.applicationCreated);
    audit.details({ slug: body.slug, externalId: body.owner.externalId, role: 'owner' });
    try {
      const { id, slug, name, ownerId } = await this.createApplication.execute(body);
      audit.details({ applicationId: id, adminId: ownerId });
      return { id, slug, name };
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Delete('applications/:applicationId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete an application and everything it owns',
    description:
      "The application, every row it owns in every domain (organizations, accounts, catalog, billing, usage, API keys, settings, webhook endpoints and their events…), its admins' memberships and its queued jobs are removed together or not at all, and cannot be restored. A person left without any application is removed, with their sessions. No webhook event is sent: the endpoints go with the application. The instance's default application is never deleted.",
  })
  @ApiParam({ name: 'applicationId', example: APPLICATION_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Deleted, with everything it owned.' })
  @ApiErrorResponses(400, 401, 404, 409)
  async delete(
    @Param('applicationId', new ZodValidationPipe(applicationIdSchema)) applicationId: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<void> {
    audit.event(OPERATOR_AUDIT_EVENTS.applicationDeleted);
    audit.details({ applicationId });
    try {
      audit.details(
        toApplicationDeletionAudit(await this.deleteApplication.execute(applicationId)),
      );
    } catch (error) {
      if (error instanceof ApplicationDeletionBlockedError) {
        audit.details({ blockedTable: error.table, blockedBy: error.constraint });
      }
      throw toAdminsHttpError(error);
    }
  }

  @Get('principals/:externalId/applications')
  @ApiOperation({
    summary: 'List the applications a person administers',
    description: 'With their role in each. Empty for a person the instance does not know.',
  })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: PRINCIPAL_APPLICATIONS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async list(
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<PrincipalApplicationsResponse> {
    audit.details({ externalId });
    try {
      return toPrincipalApplicationsResponse(await this.listApplications.execute(externalId));
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Put('applications/:applicationId/principals/:externalId')
  @ApiOperation({
    summary: 'Make a person an admin of an application, or change their role there',
    description:
      'Idempotent. Creates the person the first time the operator names them, without a password, and refreshes the display copy of their email and name otherwise. The last owner of an application keeps the role.',
  })
  @ApiParam({ name: 'applicationId', example: APPLICATION_ID_EXAMPLE })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiBody({ schema: SET_PRINCIPAL_ROLE_OPENAPI })
  @ApiResponse({ status: 200, schema: PRINCIPAL_MEMBERSHIP_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async put(
    @Param('applicationId') applicationId: string,
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @Body(new ZodValidationPipe(setPrincipalRoleSchema)) body: SetPrincipalRoleBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<PrincipalMembershipResponse> {
    audit.event(OPERATOR_AUDIT_EVENTS.principalRoleSet);
    audit.details({ applicationId, externalId, role: body.role });
    try {
      const membership = await this.setRole.execute({ applicationId, externalId, ...body });
      audit.details({ adminId: membership.adminId });
      return membership;
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Delete('applications/:applicationId/principals/:externalId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Take a person out of an application',
    description:
      'A person left without any application is removed, with their sessions. The last owner of an application is never removed.',
  })
  @ApiParam({ name: 'applicationId', example: APPLICATION_ID_EXAMPLE })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Out of the application.' })
  @ApiErrorResponses(400, 401, 404, 409)
  async remove(
    @Param('applicationId') applicationId: string,
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<void> {
    audit.event(OPERATOR_AUDIT_EVENTS.principalRemoved);
    audit.details({ applicationId, externalId });
    try {
      audit.details({ adminId: await this.removePrincipal.execute({ applicationId, externalId }) });
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Post('principals/:externalId/sessions')
  @HttpCode(201)
  @Header('Cache-Control', NO_STORE)
  @ApiOperation({
    summary: 'Open a one-time console sign-in for a person',
    description:
      'For a person the operator has authenticated itself. The token is valid one minute and spent by the console (`POST /v1/admin/session/exchange`), which then holds their session. Refused for a person who administers no application.',
  })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiResponse({ status: 201, schema: OPENED_PRINCIPAL_SESSION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async open(
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<OpenedPrincipalSessionResponse> {
    audit.event(OPERATOR_AUDIT_EVENTS.sessionOpened);
    audit.details({ externalId });
    try {
      const { adminId, token, expiresAt } = await this.openSession.execute(externalId);
      audit.details({ adminId });
      return { token, expiresAt: expiresAt.toISOString() };
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }
}
