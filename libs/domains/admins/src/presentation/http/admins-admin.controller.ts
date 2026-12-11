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
import {
  ADMIN_AREAS,
  AdminRoute,
  ApiErrorResponses,
  InstanceLevel,
  type AuditTrail,
  AuditTrailOf,
  ZodValidationPipe,
} from '@pilo/http';
import { ChangeAdminRole } from '../../application/change-admin-role.js';
import { CreateAdmin } from '../../application/create-admin.js';
import { ListAdmins } from '../../application/list-admins.js';
import { RemoveAdmin } from '../../application/remove-admin.js';
import { ADMIN_AUDIT_EVENTS, ADMIN_ID_EXAMPLE } from './admins.constants.js';
import { toAdminResponse, toAdminsHttpError } from './admins.mapper.js';
import {
  ADMIN_LIST_RESPONSE_OPENAPI,
  ADMIN_RESPONSE_OPENAPI,
  CHANGE_ADMIN_ROLE_OPENAPI,
  changeAdminRoleSchema,
  CREATE_ADMIN_OPENAPI,
  createAdminSchema,
} from './admins.schemas.js';
import type {
  AdminListResponse,
  AdminResponse,
  ChangeAdminRoleBody,
  CreateAdminBody,
} from './admins.types.js';

// The admins of an application (ADR-015 § 4): listed by every admin, managed by owners only
// (`admin.admins.manage`). At least one owner always remains. Managing them here is
// instance-level: on an operated instance the operator's platform decides who administers an
// application, through the operator API, and the list alone remains (ADR-022 § 8).
@AdminRoute(ADMIN_AREAS.admins)
@Controller('admin/admins')
export class AdminsAdminController {
  constructor(
    @Inject(ListAdmins) private readonly listAdmins: ListAdmins,
    @Inject(CreateAdmin) private readonly createAdmin: CreateAdmin,
    @Inject(ChangeAdminRole) private readonly changeRole: ChangeAdminRole,
    @Inject(RemoveAdmin) private readonly removeAdmin: RemoveAdmin,
  ) {}

  @Get()
  @ApiOperation({ summary: "List the application's admins, with their role in it" })
  @ApiResponse({ status: 200, schema: ADMIN_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async list(): Promise<AdminListResponse> {
    return { items: (await this.listAdmins.execute()).map(toAdminResponse) };
  }

  @Post()
  @HttpCode(201)
  @InstanceLevel()
  @ApiOperation({
    summary: 'Add an admin',
    description:
      "With an initial password, given to them out of band. Refused for an application in a group, whose roles are its group's alone (`409 APPLICATION_GROUPED`).",
  })
  @ApiBody({ schema: CREATE_ADMIN_OPENAPI })
  @ApiResponse({ status: 201, schema: ADMIN_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 409)
  async create(
    @Body(new ZodValidationPipe(createAdminSchema)) body: CreateAdminBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<AdminResponse> {
    audit.event(ADMIN_AUDIT_EVENTS.created);
    audit.details({ role: body.role });
    try {
      const admin = await this.createAdmin.execute(body);
      audit.details({ adminId: admin.id });
      return toAdminResponse(admin);
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Patch(':id')
  @InstanceLevel()
  @ApiOperation({
    summary: "Change an admin's role",
    description:
      "Applies to their open sessions at once. The last owner keeps the role. Refused for an application in a group, whose roles are its group's alone (`409 APPLICATION_GROUPED`).",
  })
  @ApiParam({ name: 'id', example: ADMIN_ID_EXAMPLE })
  @ApiBody({ schema: CHANGE_ADMIN_ROLE_OPENAPI })
  @ApiResponse({ status: 200, schema: ADMIN_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404, 409)
  async update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(changeAdminRoleSchema)) body: ChangeAdminRoleBody,
    @AuditTrailOf() audit: AuditTrail,
  ): Promise<AdminResponse> {
    audit.event(ADMIN_AUDIT_EVENTS.roleChanged);
    audit.details({ adminId: id, role: body.role });
    try {
      return toAdminResponse(await this.changeRole.execute({ id, role: body.role }));
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }

  @Delete(':id')
  @HttpCode(204)
  @InstanceLevel()
  @ApiOperation({
    summary: 'Remove an admin',
    description:
      "Their sessions end with them. The last owner is never removed. Refused for an application in a group, whose roles are its group's alone (`409 APPLICATION_GROUPED`).",
  })
  @ApiParam({ name: 'id', example: ADMIN_ID_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Admin removed.' })
  @ApiErrorResponses(401, 404, 409)
  async remove(@Param('id') id: string, @AuditTrailOf() audit: AuditTrail): Promise<void> {
    audit.event(ADMIN_AUDIT_EVENTS.removed);
    audit.details({ adminId: id });
    try {
      await this.removeAdmin.execute(id);
    } catch (error) {
      throw toAdminsHttpError(error);
    }
  }
}
