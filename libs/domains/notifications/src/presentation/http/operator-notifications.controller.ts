import { Body, Controller, Get, Inject, Put, Res } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse } from '@nestjs/swagger';
import {
  ADMIN_ACCOUNT_LOCAL,
  ADMIN_AREAS,
  AdminRoute,
  AdminScope,
  AdminSessionOnly,
  ApiErrorResponses,
  ZodValidationPipe,
} from '@pilo/http';
import { OperatorNotifications } from '../../application/operator-notifications.js';
import {
  OPERATOR_NOTIFICATIONS_RESPONSE_OPENAPI,
  UPDATE_OPERATOR_NOTIFICATIONS_OPENAPI,
  updateOperatorNotificationsSchema,
} from './notifications.schemas.js';
import type {
  AdminResponse,
  OperatorNotificationsResponse,
  UpdateOperatorNotificationsBody,
} from './notifications.types.js';

// The sales emails of the signed-in admin (#544), in the application the console names: their
// own, so a console session only. Every role reads the sales, so every role may receive them.
@AdminRoute(ADMIN_AREAS.email)
@Controller('admin/me/notifications')
export class OperatorNotificationsController {
  constructor(
    @Inject(OperatorNotifications) private readonly notifications: OperatorNotifications,
  ) {}

  @Get()
  @AdminSessionOnly()
  @AdminScope(ADMIN_AREAS.billing.read)
  @ApiOperation({
    summary: 'The sales events you are told about by email',
    description: 'In this application. All off until you turn some on.',
  })
  @ApiResponse({ status: 200, schema: OPERATOR_NOTIFICATIONS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 403)
  read(
    @Res({ passthrough: true }) response: AdminResponse,
  ): Promise<OperatorNotificationsResponse> {
    return this.notifications.get(adminIdOf(response));
  }

  @Put()
  @AdminSessionOnly()
  @AdminScope(ADMIN_AREAS.billing.read)
  @ApiOperation({
    summary: 'Choose the sales events you are told about by email',
    description:
      'In this application, at the email address of your admin account. The events left out keep their value. Nothing is sent while the application has no email settings, nor to an admin the cloud operator manages.',
  })
  @ApiBody({ schema: UPDATE_OPERATOR_NOTIFICATIONS_OPENAPI })
  @ApiResponse({ status: 200, schema: OPERATOR_NOTIFICATIONS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 403)
  update(
    @Body(new ZodValidationPipe(updateOperatorNotificationsSchema))
    body: UpdateOperatorNotificationsBody,
    @Res({ passthrough: true }) response: AdminResponse,
  ): Promise<OperatorNotificationsResponse> {
    return this.notifications.update(adminIdOf(response), body.events);
  }
}

function adminIdOf(response: AdminResponse): string {
  return (response.locals[ADMIN_ACCOUNT_LOCAL] as { id: string }).id;
}
