import { createHmac } from 'node:crypto';
import {
  MS_PER_SECOND,
  WEBHOOK_SECRET_PREFIX,
  WEBHOOK_SIGNATURE_VERSION,
} from './webhooks.constants.js';

// Standard Webhooks headers (ADR-018 § 2): HMAC-SHA256 of `id.timestamp.body`, keyed with the
// secret's decoded bytes. `webhook-id` is the event's id, so consumers deduplicate on it.
export function signedHeaders(input: {
  secret: string;
  eventId: string;
  sentAt: Date;
  body: string;
}): Record<string, string> {
  const timestamp = String(Math.floor(input.sentAt.getTime() / MS_PER_SECOND));
  const key = Buffer.from(input.secret.slice(WEBHOOK_SECRET_PREFIX.length), 'base64');
  const signature = createHmac('sha256', key)
    .update(`${input.eventId}.${timestamp}.${input.body}`)
    .digest('base64');
  return {
    'webhook-id': input.eventId,
    'webhook-timestamp': timestamp,
    'webhook-signature': `${WEBHOOK_SIGNATURE_VERSION},${signature}`,
  };
}
