// An endpoint as GET /v1/admin/webhooks/endpoints lists it (libs/domains/webhooks): never its
// signing secret.
export interface WebhookEndpoint {
  id: string;
  url: string;
  description: string | null;
  eventTypes: string[];
  enabled: boolean;
  // MANUAL: an admin turned it off; FAILING: its deliveries kept failing (ADR-018 § 3).
  disabledReason: WebhookDisabledReason | null;
  failingSince: string | null;
  createdAt: string;
  updatedAt: string;
}

export type WebhookDisabledReason = 'MANUAL' | 'FAILING';

// The answer to a creation or a rotation: the only time the signing secret is given.
export interface WebhookEndpointWithSecret extends WebhookEndpoint {
  secret: string;
}

export interface CreateWebhookEndpointInput {
  url: string;
  description: string | null;
  eventTypes: string[];
}

export interface UpdateWebhookEndpointInput {
  url?: string;
  description?: string | null;
  eventTypes?: string[];
  enabled?: boolean;
}

export interface WebhookSettings {
  allowPrivateAddresses: boolean;
  updatedAt: string | null;
}

// What an endpoint's badge says: receiving, turned off by an admin, or stopped after failures.
export type WebhookEndpointState = 'enabled' | 'disabled' | 'failing';

// The event types of one family (the part before the dot), in the API's order.
export interface WebhookEventGroup {
  id: string;
  types: string[];
}

// The endpoint sheet's fields, as typed.
export interface WebhookEndpointForm {
  url: string;
  description: string;
  eventTypes: string[];
}

// Why the console refuses a URL before sending it (the API checks again, and private hosts).
export type WebhookUrlProblem = 'invalid' | 'https' | 'credentials';
