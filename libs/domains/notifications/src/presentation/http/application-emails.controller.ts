import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorCodes, RUNTIME_AREAS, RuntimeRoute, ZodValidationPipe } from '@pilo/http';
import { SendApplicationEmail } from '../../application/send-application-email.js';
import { NOTIFICATIONS_ERROR_CODES } from './notifications.constants.js';
import { toNotificationsHttpError } from './notifications.mapper.js';
import { SEND_EMAIL_OPENAPI, sendEmailSchema } from './notifications.schemas.js';
import type { SendEmailBody } from './notifications.types.js';

@ApiTags('Emails')
@RuntimeRoute(RUNTIME_AREAS.emails)
@Controller('emails')
export class ApplicationEmailsController {
  constructor(
    @Inject(SendApplicationEmail) private readonly sendApplicationEmail: SendApplicationEmail,
  ) {}

  @Post()
  @HttpCode(202)
  @ApiOperation({
    operationId: 'emails.send',
    summary: 'Send an email your application wrote, to one person',
    description:
      'It leaves from the address of the email settings. `202` means queued: delivery is retried for about an hour. The content is sent as it is, without template. Calling twice sends twice.',
  })
  @ApiBody({ schema: SEND_EMAIL_OPENAPI })
  @ApiResponse({ status: 202, description: 'Email queued.' })
  @ApiErrorCodes({
    400: [NOTIFICATIONS_ERROR_CODES.invalidRequest],
    401: [],
    403: [],
    422: [NOTIFICATIONS_ERROR_CODES.notConfigured],
    429: [],
  })
  async send(@Body(new ZodValidationPipe(sendEmailSchema)) body: SendEmailBody): Promise<void> {
    try {
      await this.sendApplicationEmail.execute(body);
    } catch (error) {
      throw toNotificationsHttpError(error);
    }
  }
}
