import type { WEBHOOK_DISABLED_REASONS, WEBHOOK_EVENT_TYPES } from './webhooks.constants.js';

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];
export type WebhookDisabledReason = (typeof WEBHOOK_DISABLED_REASONS)[number];

export interface WebhookEndpointState {
  id: string;
  url: string;
  description: string | null;
  eventTypes: WebhookEventType[];
  // Encrypted with ENCRYPTION_KEY: signing needs the secret itself (ADR-018 § 2).
  encryptedSecret: string;
  enabled: boolean;
  disabledReason: WebhookDisabledReason | null;
  // Since when its deliveries keep failing; null when the last one succeeded.
  failingSince: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebhookEndpointChanges {
  url?: string;
  description?: string | null;
  eventTypes?: string[];
  enabled?: boolean;
}

export interface WebhookSettingsState {
  // A self-hosted developer testing on localhost allows private addresses (ADR-018 § 4).
  allowPrivateAddresses: boolean;
  updatedAt: Date | null;
}
