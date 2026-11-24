import { HttpError } from '@pilo-platform/http';
import { describe, expect, it } from 'vitest';
import { EmailDeliveryFailedError } from '../../domain/errors.js';
import { toEmailTemplateResponse, toNotificationsHttpError } from './notifications.mapper.js';

describe('toNotificationsHttpError', () => {
  it('answers a failed delivery with 502 and the SMTP code in its details', () => {
    const error = toNotificationsHttpError(new EmailDeliveryFailedError('EAUTH'));

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      code: 'EMAIL_DELIVERY_FAILED',
      details: { reason: 'EAUTH' },
    });
    expect((error as HttpError).getStatus()).toBe(502);
  });
});

describe('toEmailTemplateResponse', () => {
  it('lists the variables the type accepts', () => {
    const response = toEmailTemplateResponse({
      type: 'password_reset',
      locale: 'en',
      subject: 'Reset',
      text: 'text',
      html: '<p>html</p>',
      customized: false,
      updatedAt: null,
    });

    expect(response.variables).toEqual(['firstName', 'resetUrl', 'expiresInMinutes']);
  });
});
