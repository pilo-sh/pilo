import {
  WebhooksInvalidError,
  WebhookDeliveryNotFoundError,
  WebhookDeliveryPendingError,
  WebhookEndpointDisabledError,
  WebhookEndpointNotFoundError,
} from '../domain/errors.js';
import { WebhookDelivery } from '../domain/webhook-delivery.js';
import { WEBHOOK_DELIVERY_LIST_LIMITS } from './webhooks.constants.js';
import type {
  Clock,
  ListWebhookDeliveriesInput,
  WebhookDeliveryDetail,
  WebhookDeliveryLogStore,
  WebhookDeliveryPage,
  WebhookEndpointRepository,
  WebhookResendPeriod,
} from './webhooks.types.js';

// What the admin sees of the deliveries (ADR-018 § 3): each one, its attempts, and a resend
// once it has succeeded or failed. The worker's tick picks a resent delivery up within seconds.
export class WebhookDeliveryLog {
  constructor(
    private readonly log: WebhookDeliveryLogStore,
    private readonly endpoints: WebhookEndpointRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async list(endpointId: string, input: ListWebhookDeliveriesInput): Promise<WebhookDeliveryPage> {
    if (!(await this.endpoints.find(endpointId))) {
      throw new WebhookEndpointNotFoundError();
    }
    return this.log.list({
      endpointId,
      status: input.status,
      before: input.before,
      limit: input.limit ?? WEBHOOK_DELIVERY_LIST_LIMITS.default,
    });
  }

  async get(deliveryId: string): Promise<WebhookDeliveryDetail> {
    const detail = await this.log.find(deliveryId);
    if (!detail) {
      throw new WebhookDeliveryNotFoundError();
    }
    return detail;
  }

  // Every failed delivery of a period to one endpoint, e.g. after it was down.
  async resendFailed(endpointId: string, period: WebhookResendPeriod): Promise<number> {
    const endpoint = await this.endpoints.find(endpointId);
    if (!endpoint) {
      throw new WebhookEndpointNotFoundError();
    }
    if (!endpoint.isEnabled) {
      throw new WebhookEndpointDisabledError();
    }
    if (period.from >= period.to) {
      throw new WebhooksInvalidError('The period must end after it starts', 'to');
    }
    return this.log.resendFailed(endpointId, period, this.clock());
  }

  async resend(deliveryId: string): Promise<WebhookDeliveryDetail> {
    const { delivery: state } = await this.get(deliveryId);
    const endpoint = await this.endpoints.find(state.endpointId);
    if (!endpoint) {
      throw new WebhookDeliveryNotFoundError();
    }
    if (!endpoint.isEnabled) {
      throw new WebhookEndpointDisabledError();
    }
    const delivery = WebhookDelivery.restore(state);
    delivery.resend(this.clock());
    if (!(await this.log.resend(delivery, state.status))) {
      throw new WebhookDeliveryPendingError();
    }
    return this.get(deliveryId);
  }
}
