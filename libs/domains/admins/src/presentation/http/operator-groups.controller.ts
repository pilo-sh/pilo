import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Put, Query } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponses,
  ApiQueryParams,
  type AuditTrail,
  AuditTrailOf,
  OperatorRoute,
  type PageQuery,
  pageQuerySchema,
  pageRequest,
  pageResponse,
  ZodValidationPipe,
} from '@pilo/http';
import { DeleteApplicationGroup } from '../../application/delete-application-group.js';
import { GetApplicationGroup } from '../../application/get-application-group.js';
import { ListGroupPrincipals } from '../../application/list-group-principals.js';
import { PutApplicationGroup } from '../../application/put-application-group.js';
import { RemoveGroupPrincipal } from '../../application/remove-group-principal.js';
import { SetGroupPrincipalRole } from '../../application/set-group-principal-role.js';
import {
  EXTERNAL_ID_EXAMPLE,
  GROUP_EXTERNAL_ID_EXAMPLE,
  OPERATOR_AUDIT_EVENTS,
} from './admins.constants.js';
import { toAdminsHttpError, toGroupDetailsResponse, toGroupResponse } from './admins.mapper.js';
import {
  externalIdSchema,
  GROUP_DETAILS_RESPONSE_OPENAPI,
  GROUP_PRINCIPALS_RESPONSE_OPENAPI,
  GROUP_RESPONSE_OPENAPI,
  groupExternalIdSchema,
  PRINCIPAL_MEMBERSHIP_RESPONSE_OPENAPI,
  PUT_GROUP_OPENAPI,
  putGroupSchema,
  SET_PRINCIPAL_ROLE_OPENAPI,
  setPrincipalRoleSchema,
} from './admins.schemas.js';
import type {
  GroupDetailsResponse,
  GroupPrincipalsResponse,
  GroupResponse,
  PrincipalMembershipResponse,
  PutGroupBody,
  SetPrincipalRoleBody,
} from './admins.types.js';

// Groups of applications, in the operator API (ADR-022 § 9): an operator names a group, gives
// people a role in it once for every application it holds, and takes them out in one operation.
// A group is the operator's own id and a display name: what it stands for (a team, a company, an
// account) is the operator's. The operator key alone opens these routes, which do not exist on
// an instance without it (InstanceAuthGuard). Every operation is recorded in the security audit
// log.
@OperatorRoute()
@ApiTags('Operator')
@Controller('operator/groups')
export class OperatorGroupsController {
  constructor(
    @Inject(PutApplicationGroup) private readonly putGroup: PutApplicationGroup,
    @Inject(GetApplicationGroup) private readonly getGroup: GetApplicationGroup,
    @Inject(DeleteApplicationGroup) private readonly deleteGroup: DeleteApplicationGroup,
    @Inject(ListGroupPrincipals) private readonly listPrincipals: ListGroupPrincipals,
    @Inject(SetGroupPrincipalRole) private readonly setRole: SetGroupPrincipalRole,
    @Inject(RemoveGroupPrincipal) private readonly removePrincipal: RemoveGroupPrincipal,
  ) {}

  @Put(':groupExternalId')
  @ApiOperation({
    summary: 'Create a group of applications, or change its name',
    description:
      'Idempotent. The group is what is given: a `name` left out or `null` is no name. A group exists only once it is named here: every other route answers `404 GROUP_NOT_FOUND` for an unknown one. It holds no application and nobody until the operator says so.',
  })
  @ApiParam({ name: 'groupExternalId', example: GROUP_EXTERNAL_ID_EXAMPLE })
  @ApiBody({ schema: PUT_GROUP_OPENAPI })
  @ApiResponse({ status: 200, schema: GROUP_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async put(
    @Param('groupExternalId', new ZodValidationPipe(groupExternalIdSchema)) externalId: string,
    @Body(new ZodValidationPipe(putGroupSchema)) body: PutGroupBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<GroupResponse> {
    audit.event(OPERATOR_AUDIT_EVENTS.groupSet);
    // Whether a name is given, never the name.
    audit.details({ group: externalId, named: body.name !== undefined && body.name !== null });
    try {
      return toGroupResponse(await this.putGroup.execute({ externalId, name: body.name }));
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Get(':groupExternalId')
  @ApiOperation({
    summary: 'Read a group, its applications and how many people it counts',
    description:
      'The applications it holds, by name, and the number of people and of owners. `404 GROUP_NOT_FOUND` for an unknown group.',
  })
  @ApiParam({ name: 'groupExternalId', example: GROUP_EXTERNAL_ID_EXAMPLE })
  @ApiResponse({ status: 200, schema: GROUP_DETAILS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async get(
    @Param('groupExternalId', new ZodValidationPipe(groupExternalIdSchema)) externalId: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<GroupDetailsResponse> {
    audit.details({ group: externalId });
    try {
      return toGroupDetailsResponse(await this.getGroup.execute(externalId));
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Delete(':groupExternalId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete a group that holds no application',
    description:
      'Deleting a group never deletes an application: refused with `409 GROUP_NOT_EMPTY` while it holds one; move or delete its applications first. The roles its people held in it go with it, and a person left without any application or group is removed, with their sessions. `404 GROUP_NOT_FOUND` for an unknown group.',
  })
  @ApiParam({ name: 'groupExternalId', example: GROUP_EXTERNAL_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Deleted, with the roles held in it.' })
  @ApiErrorResponses(400, 401, 404, 409)
  async delete(
    @Param('groupExternalId', new ZodValidationPipe(groupExternalIdSchema)) externalId: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<void> {
    audit.event(OPERATOR_AUDIT_EVENTS.groupDeleted);
    audit.details({ group: externalId });
    try {
      const { memberships, principals } = await this.deleteGroup.execute(externalId);
      audit.details({ rolesRemoved: memberships, principalsRemoved: principals });
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Get(':groupExternalId/principals')
  @ApiOperation({
    summary: 'List the people of a group, with their role in it',
    description:
      "A page at a time, by the operator's id for the person. Their role in the group is their role in every application it holds. `404 GROUP_NOT_FOUND` for an unknown group; `400 INVALID_REQUEST` for a cursor that is not one of this list.",
  })
  @ApiParam({ name: 'groupExternalId', example: GROUP_EXTERNAL_ID_EXAMPLE })
  @ApiQueryParams(pageQuerySchema)
  @ApiResponse({ status: 200, schema: GROUP_PRINCIPALS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async principals(
    @Param('groupExternalId', new ZodValidationPipe(groupExternalIdSchema)) externalId: string,
    @Query(new ZodValidationPipe(pageQuerySchema)) page: PageQuery,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<GroupPrincipalsResponse> {
    audit.details({ group: externalId });
    try {
      const slice = await this.listPrincipals.execute(externalId, pageRequest(page));
      return pageResponse(slice, ({ externalId: id, email, name, role }) => ({
        externalId: id,
        email,
        name,
        role,
      }));
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Put(':groupExternalId/principals/:externalId')
  @ApiOperation({
    summary: 'Give a person a role in a group, or change it',
    description:
      'Idempotent. Their role in the group is their role in every application the group holds, and in those it will hold: it is read from the group at each request, so a change applies to their open sessions at their next request. Creates the person the first time the operator names them, without a password, and refreshes the display copy of their email and name otherwise. The last owner of a group that holds applications keeps the role (`409 GROUP_SOLE_OWNER`). `404 GROUP_NOT_FOUND` for an unknown group.',
  })
  @ApiParam({ name: 'groupExternalId', example: GROUP_EXTERNAL_ID_EXAMPLE })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiBody({ schema: SET_PRINCIPAL_ROLE_OPENAPI })
  @ApiResponse({ status: 200, schema: PRINCIPAL_MEMBERSHIP_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async putPrincipal(
    @Param('groupExternalId', new ZodValidationPipe(groupExternalIdSchema)) group: string,
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @Body(new ZodValidationPipe(setPrincipalRoleSchema)) body: SetPrincipalRoleBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<PrincipalMembershipResponse> {
    audit.event(OPERATOR_AUDIT_EVENTS.groupPrincipalRoleSet);
    audit.details({ group, externalId, role: body.role });
    try {
      const membership = await this.setRole.execute({
        groupExternalId: group,
        externalId,
        ...body,
      });
      audit.details({ adminId: membership.adminId });
      return membership;
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Delete(':groupExternalId/principals/:externalId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Take a person out of a group',
    description:
      'One operation ends their role in every application of the group: from their next request on, those applications do not exist for them. Every console session and one-time sign-in token of theirs ends with it, whatever else they still administer; a person left without any application or group is removed. The last owner of a group that holds applications is never removed (`409 GROUP_SOLE_OWNER`). `404 GROUP_NOT_FOUND` for an unknown group, `404 PRINCIPAL_NOT_FOUND` for a person unknown or without a role in it.',
  })
  @ApiParam({ name: 'groupExternalId', example: GROUP_EXTERNAL_ID_EXAMPLE })
  @ApiParam({ name: 'externalId', example: EXTERNAL_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Out of the group, their sessions ended.' })
  @ApiErrorResponses(400, 401, 404, 409)
  async removeFromGroup(
    @Param('groupExternalId', new ZodValidationPipe(groupExternalIdSchema)) group: string,
    @Param('externalId', new ZodValidationPipe(externalIdSchema)) externalId: string,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<void> {
    audit.event(OPERATOR_AUDIT_EVENTS.groupPrincipalRemoved);
    audit.details({ group, externalId });
    try {
      const { adminId, sessions, signInTokens } = await this.removePrincipal.execute({
        groupExternalId: group,
        externalId,
      });
      audit.details({ adminId, sessionsRemoved: sessions, signInTokensRemoved: signInTokens });
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }
}
