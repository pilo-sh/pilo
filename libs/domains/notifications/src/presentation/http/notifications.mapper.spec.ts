import { HttpError } from '@pilo-platform/http';
import { describe, expect, it } from 'vitest';
import { EmailDeliveryFailedError } from '../../domain/errors.js';
import { toNotificationsHttpError } from './notifications.mapper.js';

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
