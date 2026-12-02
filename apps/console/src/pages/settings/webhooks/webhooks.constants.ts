import type { StatusTone } from '@/components/patterns/patterns.types';
import type { WebhookEndpointForm, WebhookEndpointState } from './webhooks.types';

// libs/domains/webhooks, webhooks-admin.controller.ts (ADR-018).
export const WEBHOOKS_API = '/v1/admin/webhooks';
export const WEBHOOK_ENDPOINTS_API = `${WEBHOOKS_API}/endpoints`;
export const WEBHOOK_EVENT_TYPES_API = `${WEBHOOKS_API}/event-types`;
export const WEBHOOK_SETTINGS_API = `${WEBHOOKS_API}/settings`;

export const WEBHOOK_ENDPOINTS_KEY = ['webhooks', 'endpoints'] as const;
export const WEBHOOK_EVENT_TYPES_KEY = ['webhooks', 'event-types'] as const;
export const WEBHOOK_SETTINGS_KEY = ['webhooks', 'settings'] as const;

// The API's limits (libs/domains/webhooks, webhooks.constants.ts).
export const WEBHOOK_URL_MAX_LENGTH = 2048;
export const WEBHOOK_DESCRIPTION_MAX_LENGTH = 200;

// A row shows this many event types, then how many more.
export const WEBHOOK_EVENTS_SHOWN = 2;

export const WEBHOOK_STATE_TONES: Readonly<Record<WebhookEndpointState, StatusTone>> = {
  enabled: 'success',
  disabled: 'neutral',
  failing: 'danger',
};

export const EMPTY_WEBHOOK_FORM: WebhookEndpointForm = { url: '', description: '', eventTypes: [] };

// What the console accepts before asking the API: HTTPS, and plain HTTP once private addresses
// are allowed (for localhost).
export const WEBHOOK_SECURE_PROTOCOL = 'https:';
export const WEBHOOK_LOCAL_PROTOCOL = 'http:';
