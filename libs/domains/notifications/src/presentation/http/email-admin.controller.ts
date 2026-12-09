import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminRoute, ApiErrorResponses, ZodValidationPipe, ADMIN_AREAS } from '@pilo/http';
import { GetEmailSettings } from '../../application/get-email-settings.js';
import { GetEmailTemplate } from '../../application/get-email-template.js';
import { ListEmailTemplates } from '../../application/list-email-templates.js';
import { PutEmailTemplate } from '../../application/put-email-template.js';
import { ResetEmailTemplate } from '../../application/reset-email-template.js';
import { SendTestEmail } from '../../application/send-test-email.js';
import { UpdateEmailSettings } from '../../application/update-email-settings.js';
import { EMAIL_TYPE_EXAMPLE, LOCALE_EXAMPLE } from './notifications.constants.js';
import {
  toEmailSettingsResponse,
  toEmailTemplateResponse,
  toNotificationsHttpError,
} from './notifications.mapper.js';
import {
  EMAIL_SETTINGS_RESPONSE_OPENAPI,
  EMAIL_TEMPLATE_BODY_OPENAPI,
  EMAIL_TEMPLATE_LIST_RESPONSE_OPENAPI,
  EMAIL_TEMPLATE_RESPONSE_OPENAPI,
  emailTemplateBodySchema,
  SEND_TEST_EMAIL_OPENAPI,
  sendTestEmailSchema,
  UPDATE_EMAIL_SETTINGS_OPENAPI,
  updateEmailSettingsSchema,
} from './notifications.schemas.js';
import type {
  EmailSettingsResponse,
  EmailTemplateBody,
  EmailTemplateListResponse,
  EmailTemplateResponse,
  SendTestEmailBody,
  UpdateEmailSettingsBody,
} from './notifications.types.js';

// Instance email configuration (ADR-007): SMTP settings and template overrides.
@AdminRoute(ADMIN_AREAS.email)
@Controller('admin/email')
export class EmailAdminController {
  constructor(
    @Inject(GetEmailSettings) private readonly getSettings: GetEmailSettings,
    @Inject(UpdateEmailSettings) private readonly updateSettings: UpdateEmailSettings,
    @Inject(SendTestEmail) private readonly sendTestEmail: SendTestEmail,
    @Inject(ListEmailTemplates) private readonly listTemplates: ListEmailTemplates,
    @Inject(GetEmailTemplate) private readonly getTemplate: GetEmailTemplate,
    @Inject(PutEmailTemplate) private readonly putTemplate: PutEmailTemplate,
    @Inject(ResetEmailTemplate) private readonly resetTemplate: ResetEmailTemplate,
  ) {}

  @Get('settings')
  @ApiOperation({ summary: 'Read the SMTP settings (the password is never returned)' })
  @ApiResponse({ status: 200, schema: EMAIL_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async readSettings(): Promise<EmailSettingsResponse> {
    return toEmailSettingsResponse(await this.getSettings.execute());
  }

  @Put('settings')
  @ApiOperation({
    summary: 'Replace the SMTP settings',
    description:
      'On an operated instance the server must be public and answer on port 25, 465, 587 or 2525: a private, loopback, link-local or reserved address, or a name resolving to one, is refused (422 EMAIL_DESTINATION_REFUSED). A self-hosted instance accepts any server.',
  })
  @ApiBody({ schema: UPDATE_EMAIL_SETTINGS_OPENAPI })
  @ApiResponse({ status: 200, schema: EMAIL_SETTINGS_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 422)
  async replaceSettings(
    @Body(new ZodValidationPipe(updateEmailSettingsSchema)) body: UpdateEmailSettingsBody,
  ): Promise<EmailSettingsResponse> {
    try {
      return toEmailSettingsResponse(await this.updateSettings.execute(body));
    } catch (error) {
      throw toNotificationsHttpError(error);
    }
  }

  @Post('test')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Send a test email now with the current settings',
    description:
      'Synchronous: a 502 reports the SMTP error code (e.g. EAUTH, ECONNECTION). On an operated instance the server is resolved and checked again: 422 EMAIL_DESTINATION_REFUSED when it is, or now resolves to, a private or reserved address.',
  })
  @ApiBody({ schema: SEND_TEST_EMAIL_OPENAPI })
  @ApiResponse({ status: 204, description: 'Email accepted by the SMTP server.' })
  @ApiErrorResponses(400, 401, 422, 502)
  async test(
    @Body(new ZodValidationPipe(sendTestEmailSchema)) body: SendTestEmailBody,
  ): Promise<void> {
    try {
      await this.sendTestEmail.execute(body);
    } catch (error) {
      throw toNotificationsHttpError(error);
    }
  }

  @Get('templates')
  @ApiOperation({ summary: 'List the effective templates (built-in and overrides)' })
  @ApiResponse({ status: 200, schema: EMAIL_TEMPLATE_LIST_RESPONSE_OPENAPI })
  @ApiErrorResponses(401)
  async listEffectiveTemplates(): Promise<EmailTemplateListResponse> {
    return { items: (await this.listTemplates.execute()).map(toEmailTemplateResponse) };
  }

  @Get('templates/:type/:locale')
  @ApiOperation({ summary: 'Read the effective template of a type and locale' })
  @ApiParam({ name: 'type', example: EMAIL_TYPE_EXAMPLE })
  @ApiParam({ name: 'locale', example: LOCALE_EXAMPLE })
  @ApiResponse({ status: 200, schema: EMAIL_TEMPLATE_RESPONSE_OPENAPI })
  @ApiErrorResponses(401, 404)
  async readTemplate(
    @Param('type') type: string,
    @Param('locale') locale: string,
  ): Promise<EmailTemplateResponse> {
    try {
      return toEmailTemplateResponse(await this.getTemplate.execute({ type, locale }));
    } catch (error) {
      throw toNotificationsHttpError(error);
    }
  }

  @Put('templates/:type/:locale')
  @ApiOperation({
    summary: 'Override the template of a type and locale',
    description: 'Placeholders use `{{variable}}`; only the variables of the type are allowed.',
  })
  @ApiParam({ name: 'type', example: EMAIL_TYPE_EXAMPLE })
  @ApiParam({ name: 'locale', example: LOCALE_EXAMPLE })
  @ApiBody({ schema: EMAIL_TEMPLATE_BODY_OPENAPI })
  @ApiResponse({ status: 200, schema: EMAIL_TEMPLATE_RESPONSE_OPENAPI })
  @ApiErrorResponses(400, 401, 404)
  async overrideTemplate(
    @Param('type') type: string,
    @Param('locale') locale: string,
    @Body(new ZodValidationPipe(emailTemplateBodySchema)) body: EmailTemplateBody,
  ): Promise<EmailTemplateResponse> {
    try {
      const template = await this.putTemplate.execute({ type, locale, content: body });
      return toEmailTemplateResponse({ ...template.toState(), customized: true });
    } catch (error) {
      throw toNotificationsHttpError(error);
    }
  }

  @Delete('templates/:type/:locale')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove an override: the built-in template applies again' })
  @ApiParam({ name: 'type', example: EMAIL_TYPE_EXAMPLE })
  @ApiParam({ name: 'locale', example: LOCALE_EXAMPLE })
  @ApiResponse({ status: 204, description: 'Override removed.' })
  @ApiErrorResponses(401, 404)
  async removeOverride(
    @Param('type') type: string,
    @Param('locale') locale: string,
  ): Promise<void> {
    try {
      await this.resetTemplate.execute({ type, locale });
    } catch (error) {
      throw toNotificationsHttpError(error);
    }
  }
}
