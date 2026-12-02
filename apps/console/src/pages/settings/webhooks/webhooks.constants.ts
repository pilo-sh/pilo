import type { StatusTone } from '@/components/patterns/patterns.types';
import type {
  WebhookDeliveryStatus,
  WebhookEndpointForm,
  WebhookEndpointState,
} from './webhooks.types';

// libs/domains/webhooks, webhooks-admin.controller.ts (ADR-018).
export const WEBHOOKS_API = '/v1/admin/webhooks';
export const WEBHOOK_ENDPOINTS_API = `${WEBHOOKS_API}/endpoints`;
export const WEBHOOK_EVENT_TYPES_API = `${WEBHOOKS_API}/event-types`;
export const WEBHOOK_SETTINGS_API = `${WEBHOOKS_API}/settings`;
export const WEBHOOK_DELIVERIES_API = `${WEBHOOKS_API}/deliveries`;

export const WEBHOOK_ENDPOINTS_KEY = ['webhooks', 'endpoints'] as const;
export const WEBHOOK_EVENT_TYPES_KEY = ['webhooks', 'event-types'] as const;
export const WEBHOOK_SETTINGS_KEY = ['webhooks', 'settings'] as const;
export const WEBHOOK_DELIVERIES_KEY = ['webhooks', 'deliveries'] as const;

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

// The delivery statuses, in the filter's order (libs/domains/webhooks, webhooks.constants.ts).
export const WEBHOOK_DELIVERY_STATUSES: readonly WebhookDeliveryStatus[] = [
  'SUCCEEDED',
  'FAILED',
  'PENDING',
];

export const WEBHOOK_DELIVERY_TONES: Readonly<Record<WebhookDeliveryStatus, StatusTone>> = {
  SUCCEEDED: 'success',
  FAILED: 'danger',
  PENDING: 'warning',
};

// How often a delivery being tried is read again.
export const WEBHOOK_PENDING_REFRESH_MS = 5_000;

// Deliveries read a page at a time (the API allows up to 100).
export const WEBHOOK_DELIVERY_PAGE_SIZE = 25;

// How far back "resend failed deliveries" reaches, in hours: deliveries are kept 30 days.
export const WEBHOOK_RESEND_WINDOWS = [24, 72, 168, 720] as const;
export const WEBHOOK_RESEND_DEFAULT_WINDOW = 24;
export const HOUR_MS = 3_600_000;
