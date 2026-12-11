import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Patch,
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
import { CreateGroupedApplication } from '../../application/create-grouped-application.js';
import { DeleteApplication } from '../../application/delete-application.js';
import { DeletePrincipal } from '../../application/delete-principal.js';
import { ListPrincipalApplications } from '../../application/list-principal-applications.js';
import { MoveApplication } from '../../application/move-application.js';
import { OpenPrincipalSession } from '../../application/open-principal-session.js';
import { RemovePrincipal } from '../../application/remove-principal.js';
import { SetPrincipalRole } from '../../application/set-principal-role.js';
import { UpdatePrincipal } from '../../application/update-principal.js';
import {
  APPLICATION_ID_EXAMPLE,
  EXTERNAL_ID_EXAMPLE,
  NO_STORE,
  OPERATOR_AUDIT_EVENTS,
} from './admins.constants.js';
import { ApplicationDeletionBlockedError, PrincipalSoleOwnerError } from '../../domain/errors.js';
import {
  toAdminsHttpError,
  toApplicationDeletionAudit,
  toApplicationMoveAudit,
  toMovedApplicationResponse,
  toPrincipalDeletionAudit,
  toPrincipalApplicationsResponse,
} from './admins.mapper.js';
import {
  applicationIdSchema,
  CREATE_APPLICATION_OPENAPI,
  createApplicationSchema,
  CREATED_APPLICATION_RESPONSE_OPENAPI,
  externalIdSchema,
  MOVE_APPLICATION_OPENAPI,
  MOVED_APPLICATION_RESPONSE_OPENAPI,
  moveApplicationSchema,
  OPENED_PRINCIPAL_SESSION_RESPONSE_OPENAPI,
  PRINCIPAL_APPLICATIONS_RESPONSE_OPENAPI,
  PRINCIPAL_MEMBERSHIP_RESPONSE_OPENAPI,
  PRINCIPAL_RESPONSE_OPENAPI,
  SET_PRINCIPAL_ROLE_OPENAPI,
  setPrincipalRoleSchema,
  UPDATE_PRINCIPAL_OPENAPI,
  updatePrincipalSchema,
} from './admins.schemas.js';
import type {
  CreateApplicationBody,
  CreatedApplicationResponse,
  MoveApplicationBody,
  MovedApplicationResponse,
  OpenedPrincipalSessionResponse,
  PrincipalApplicationsResponse,
  PrincipalMembershipResponse,
  PrincipalResponse,
  SetPrincipalRoleBody,
  UpdatePrincipalBody,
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
    @Inject(CreateGroupedApplication)
    private readonly createGroupedApplication: CreateGroupedApplication,
    @Inject(DeleteApplication) private readonly deleteApplication: DeleteApplication,
    @Inject(MoveApplication) private readonly moveApplication: MoveApplication,
    @Inject(ListPrincipalApplications)
    private readonly listApplications: ListPrincipalApplications,
    @Inject(SetPrincipalRole) private readonly setRole: SetPrincipalRole,
    @Inject(RemovePrincipal) private readonly removePrincipal: RemovePrincipal,
    @Inject(UpdatePrincipal) private readonly updatePrincipal: UpdatePrincipal,
    @Inject(DeletePrincipal) private readonly deletePrincipal: DeletePrincipal,
    @Inject(OpenPrincipalSession) private readonly openSession: OpenPrincipalSession,
  ) {}

  @Post('applications')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create an application with its owner, or in a group',
    description:
      'The application, its own copy of the built-in roles and its owner are created together or not at all. The owner is the person the operator knows as `owner.externalId`, created if the instance does not know them. With `group` instead of `owner`, the application is created in that group, whose people hold their role in it at once: the group must exist (`404 GROUP_NOT_FOUND`) and have an owner (`409 GROUP_HAS_NO_OWNER`). Giving both or neither is refused (`400 INVALID_REQUEST`). Also `409 APPLICATION_SLUG_TAKEN` and `422 APPLICATION_SLUG_RESERVED`.',
  })
  @ApiBody({ schema: CREATE_APPLICATION_OPENAPI })
  @ApiResponse({ status: 201, schema: CREATED_APPLICATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409, 422)
  async create(
    @Body(new ZodValidationPipe(createApplicationSchema)) body: CreateApplicationBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<CreatedApplicationResponse> {
    audit.event(OPERATOR_AUDIT_EVENTS.applicationCreated);
    audit.details(
      body.owner === undefined
        ? { slug: body.slug, group: body.group?.externalId ?? null }
        : { slug: body.slug, externalId: body.owner.externalId, role: 'owner' },
    );
    try {
      if (body.owner === undefined) {
        const { id, slug, name } = await this.createGroupedApplication.execute({
          slug: body.slug,
          name: body.name,
          // One of the two is given (createApplicationSchema).
          group: body.group?.externalId ?? '',
        });
        audit.details({ applicationId: id });
        return { id, slug, name };
      }
      const { id, slug, name, ownerId } = await this.createApplication.execute({
        slug: body.slug,
        name: body.name,
        owner: body.owner,
      });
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

  @Patch('applications/:applicationId')
  @ApiOperation({
    summary: 'Put an application in a group, move it to another one or take it out of any',
    description:
      "In one transaction. Into a group, which must exist (`404 GROUP_NOT_FOUND`) and have an owner (`409 GROUP_HAS_NO_OWNER`): the roles held in the application itself are removed, since a grouped application takes its roles from its group alone; give a role in the group first to whoever must keep their access. From a group to another: its roles are the new group's from the next request on. Out of any group (`null`): the owners of the group it leaves become owners of the application itself, and nobody else keeps a role there. Moving it where it already is changes nothing. The instance's default application is never grouped (`409 APPLICATION_IS_DEFAULT`).",
  })
  @ApiParam({ name: 'applicationId', example: APPLICATION_ID_EXAMPLE })
  @ApiBody({ schema: MOVE_APPLICATION_OPENAPI })
  @ApiResponse({ status: 200, schema: MOVED_APPLICATION_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async move(
    @Param('applicationId', new ZodValidationPipe(applicationIdSchema)) applicationId: string,
    @Body(new ZodValidationPipe(moveApplicationSchema)) body: MoveApplicationBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<MovedApplicationResponse> {
    audit.event(OPERATOR_AUDIT_EVENTS.applicationMoved);
    audit.details({ applicationId, group: body.group?.externalId ?? null });
    try {
      const moved = await this.moveApplication.execute({
        applicationId,
        group: body.group?.externalId ?? null,
      });
      audit.details(toApplicationMoveAudit(moved));
      return toMovedApplicationResponse(moved);
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Get('principals/:externalId/applications')
  @ApiOperation({
    summary: 'List the applications a person administers',
    description:
      'In themselves or through the group they belong to (`group`), with the role that applies in each, and whether the person is its only owner (`soleOwner`). Empty for a person the instance does not know.',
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
      'Idempotent. Creates the person the first time the operator names them, without a password, and refreshes the display copy of their email and name otherwise. The last owner of an application keeps the role (`409 APPLICATION_LAST_OWNER`). Refused for a grouped application, whose roles are those of its group alone (`409 APPLICATION_GROUPED`): give the role in the group.',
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
      'A person left without any application or group is removed, with their sessions. The last owner of an application is never removed (`409 APPLICATION_LAST_OWNER`). Refused for a grouped application, whose roles are those of its group alone (`409 APPLICATION_GROUPED`): take the person out of the group.',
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

  @Patch('principals/:externalId')
  @ApiOperation({
    summary: "Change the display copy of a person's email and name",
    description:
      'Once for every application the person administers: they are one person, whatever the application. At least one of `email` and `name`; what is left out is unchanged. The email stays a display copy: it identifies nobody and may be the email of another admin. An admin who signs in with a password is nobody the operator manages, and is never reached.',
  })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiBody({ schema: UPDATE_PRINCIPAL_OPENAPI })
  @ApiResponse({ status: 200, schema: PRINCIPAL_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async update(
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @Body(new ZodValidationPipe(updatePrincipalSchema)) body: UpdatePrincipalBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<PrincipalResponse> {
    audit.event(OPERATOR_AUDIT_EVENTS.principalUpdated);
    // Which fields, never their value.
    audit.details({
      externalId,
      fields: (['email', 'name'] as const).filter((field) => body[field] !== undefined),
    });
    try {
      const { adminId, email, name } = await this.updatePrincipal.execute({ externalId, ...body });
      audit.details({ adminId });
      return { externalId, email, name };
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Delete('principals/:externalId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove a person from every application',
    description:
      'The person, their membership of every application, their role in every group, their console sessions and their one-time sign-in tokens are removed together or not at all, and a person who administers no application any more is removed too. Refused with `409 PRINCIPAL_SOLE_OWNER` while they are the only owner of an application, or of a group that holds applications: `details.applications` lists every such application (`id`, `slug`, `name`), the ones `soleOwner` marks in the listing, and nothing is removed. Give each of them, or its group, another owner or delete it, then ask again.',
  })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Removed, with their sessions and sign-in tokens.' })
  @ApiErrorResponses(400, 401, 404, 409)
  async deleteWhole(
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<void> {
    audit.event(OPERATOR_AUDIT_EVENTS.principalDeleted);
    audit.details({ externalId });
    try {
      audit.details(toPrincipalDeletionAudit(await this.deletePrincipal.execute(externalId)));
    } catch (error) {
      if (error instanceof PrincipalSoleOwnerError) {
        audit.details({ soleOwnerOf: error.applications.map(({ id }) => id) });
      }
      throw toAdminsHttpError(error);
    }
  }

  @Post('principals/:externalId/sessions')
  @HttpCode(201)
  @Header('Cache-Control', NO_STORE)
  @ApiOperation({
    summary: 'Open a one-time console sign-in for a person',
    description:
      'For a person the operator has authenticated itself. The token is valid one minute and spent by the console (`POST /v1/admin/session/exchange`), which then holds their session. Refused for a person who administers no application, in itself or through a group.',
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
