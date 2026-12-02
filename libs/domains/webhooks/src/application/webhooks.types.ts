import type { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import type { WebhookSettingsState } from '../domain/webhooks.types.js';

export type Clock = () => Date;

export interface WebhookEndpointRepository {
  // Oldest first.
  list(): Promise<WebhookEndpoint[]>;
  find(id: string): Promise<WebhookEndpoint | null>;
  count(): Promise<number>;
  save(endpoint: WebhookEndpoint): Promise<void>;
  // False when there was nothing to delete.
  delete(id: string): Promise<boolean>;
}

export interface WebhookSettingsRepository {
  get(): Promise<WebhookSettingsState>;
  save(settings: WebhookSettingsState): Promise<void>;
}

export interface CreateWebhookEndpointInput {
  url: string;
  description?: string | null;
  eventTypes: string[];
}

export interface UpdateWebhookEndpointInput {
  url?: string;
  description?: string | null;
  eventTypes?: string[];
  enabled?: boolean;
}

// The signing secret is returned here only: at creation and at rotation.
export interface WebhookEndpointWithSecret {
  endpoint: WebhookEndpoint;
  secret: string;
}
