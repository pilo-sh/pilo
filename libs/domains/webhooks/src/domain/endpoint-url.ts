import { isPrivateHost } from '@pilo/outbound';
import { WebhooksInvalidError, WebhookUrlRefusedError } from './errors.js';
import { WEBHOOK_URL_MAX_LENGTH } from './webhooks.constants.js';

// Checks an endpoint URL before it is saved: HTTPS, no credentials, and never a private host
// unless the instance allows private addresses (then plain HTTP is allowed too, for localhost).
// The address rule is the instance's (`@pilo/outbound`); names are resolved, and checked again,
// at each delivery.
export function assertEndpointUrl(raw: string, allowPrivateAddresses: boolean): string {
  if (raw.length > WEBHOOK_URL_MAX_LENGTH) {
    throw new WebhooksInvalidError(
      `url must contain at most ${WEBHOOK_URL_MAX_LENGTH} characters`,
      'url',
    );
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new WebhooksInvalidError('url must be an absolute URL', 'url');
  }
  if (url.username !== '' || url.password !== '') {
    throw new WebhookUrlRefusedError('credentials in the URL');
  }
  const isHttps = url.protocol === 'https:';
  if (!isHttps && !(allowPrivateAddresses && url.protocol === 'http:')) {
    throw new WebhookUrlRefusedError('it must use HTTPS');
  }
  if (!allowPrivateAddresses && isPrivateHost(url.hostname)) {
    throw new WebhookUrlRefusedError('a private, loopback or link-local address');
  }
  return url.toString();
}
