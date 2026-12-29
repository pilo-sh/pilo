import { HttpError } from '@pilo/http';
import type { EffectiveEmailTemplate } from '../../application/notifications.types.js';
import type { EmailSettings } from '../../domain/email-settings.js';
import { EMAIL_TYPE_VARIABLES } from '../../domain/notifications.constants.js';
import {
  ApplicationEmailInvalidError,
  EmailDeliveryFailedError,
  EmailDestinationRefusedError,
  EmailNotConfiguredError,
  EmailSettingsInvalidError,
  EmailTemplateInvalidError,
  EmailTemplateNotFoundError,
  UnknownEmailTypeError,
} from '../../domain/errors.js';
import { NOTIFICATIONS_ERROR_CODES } from './notifications.constants.js';
import type { EmailSettingsResponse, EmailTemplateResponse } from './notifications.types.js';

// Never exposes the (encrypted) password.
export function toEmailSettingsResponse(settings: EmailSettings | null): EmailSettingsResponse {
  if (!settings) {
    return {
      configured: false,
      smtpHost: null,
      smtpPort: null,
      smtpSecure: null,
      smtpUsername: null,
      smtpPasswordSet: false,
      fromAddress: null,
      fromName: null,
      defaultLocale: null,
      updatedAt: null,
    };
  }
  const { encryptedSmtpPassword, updatedAt, ...state } = settings.toState();
  return {
    configured: true,
    ...state,
    smtpPasswordSet: encryptedSmtpPassword !== null,
    updatedAt: updatedAt.toISOString(),
  };
}

export function toEmailTemplateResponse(template: EffectiveEmailTemplate): EmailTemplateResponse {
  return {
    ...template,
    updatedAt: template.updatedAt?.toISOString() ?? null,
    variables: [...EMAIL_TYPE_VARIABLES[template.type]],
  };
}

export function toNotificationsHttpError(error: unknown): unknown {
  if (
    error instanceof ApplicationEmailInvalidError ||
    error instanceof EmailSettingsInvalidError ||
    error instanceof EmailTemplateInvalidError
  ) {
    return new HttpError(400, NOTIFICATIONS_ERROR_CODES.invalidRequest, error.message);
  }
  if (error instanceof UnknownEmailTypeError) {
    return new HttpError(404, NOTIFICATIONS_ERROR_CODES.unknownEmailType, error.message);
  }
  if (error instanceof EmailTemplateNotFoundError) {
    return new HttpError(404, NOTIFICATIONS_ERROR_CODES.templateNotFound, error.message);
  }
  if (error instanceof EmailNotConfiguredError) {
    return new HttpError(422, NOTIFICATIONS_ERROR_CODES.notConfigured, error.message);
  }
  if (error instanceof EmailDestinationRefusedError) {
    return new HttpError(422, NOTIFICATIONS_ERROR_CODES.destinationRefused, error.message, {
      details: { fields: [{ path: error.field, message: error.message }] },
    });
  }
  if (error instanceof EmailDeliveryFailedError) {
    // The SMTP code (EAUTH, ECONNECTION…) lets the console say what to check.
    return new HttpError(502, NOTIFICATIONS_ERROR_CODES.deliveryFailed, error.message, {
      details: { reason: error.reason },
    });
  }
  return error;
}
