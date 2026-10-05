import type { JobDefinition } from '@pilo-platform/jobs';
import type { ProcessWebhookEventJob } from './billing.types.js';

export const PROVIDER_CONFIGURATION_REPOSITORY = Symbol('PROVIDER_CONFIGURATION_REPOSITORY');
export const BILLING_SETTINGS_REPOSITORY = Symbol('BILLING_SETTINGS_REPOSITORY');
export const PRICE_MAPPING_REPOSITORY = Symbol('PRICE_MAPPING_REPOSITORY');
export const WEBHOOK_EVENT_REPOSITORY = Symbol('WEBHOOK_EVENT_REPOSITORY');
export const BILLING_PROVIDERS_REGISTRY = Symbol('BILLING_PROVIDERS_REGISTRY');

// Ports implemented by apps/api with the catalog, identity and organizations domains.
export const BILLING_CATALOG_PRICES = Symbol('BILLING_CATALOG_PRICES');
export const BILLING_CATALOG_SALES = Symbol('BILLING_CATALOG_SALES');
export const BILLING_CATALOG_PURCHASES = Symbol('BILLING_CATALOG_PURCHASES');
export const BILLING_PERSON_RESOLVER = Symbol('BILLING_PERSON_RESOLVER');
export const BILLING_ORGANIZATION_DIRECTORY = Symbol('BILLING_ORGANIZATION_DIRECTORY');
export const SALES_STORE = Symbol('SALES_STORE');

export const BILLING_PERMISSION = 'billing.manage';

// The provider retries undelivered webhooks for days; processing failures are retried here
// with backoff for about an hour, then stay FAILED in the inbox for the admin to see.
export const PROCESS_WEBHOOK_EVENT_JOB: JobDefinition<ProcessWebhookEventJob> = {
  name: 'billing.process-webhook-event',
  retryLimit: 8,
  retryDelaySeconds: 30,
  retryBackoff: true,
  expireInSeconds: 120,
};
export const WEBHOOK_EVENTS_PAGE_SIZE = 100;
