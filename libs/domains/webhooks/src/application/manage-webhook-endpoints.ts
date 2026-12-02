import type { SecretCipher } from '@pilo/encryption';
import { generateId } from '@pilo/ids';
import { assertEndpointUrl } from '../domain/endpoint-url.js';
import { WebhookEndpointNotFoundError, WebhookEndpointsLimitError } from '../domain/errors.js';
import { generateSigningSecret } from '../domain/signing-secret.js';
import { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import { WEBHOOK_ENDPOINT_ID_PREFIX, WEBHOOK_ENDPOINTS_MAX } from '../domain/webhooks.constants.js';
import type {
  Clock,
  CreateWebhookEndpointInput,
  UpdateWebhookEndpointInput,
  WebhookEndpointRepository,
  WebhookEndpointWithSecret,
  WebhookSettingsRepository,
} from './webhooks.types.js';

// The admin's webhook endpoints (ADR-018): their URL is checked against the instance's own
// network, and their signing secret is encrypted at rest and shown once.
export class ManageWebhookEndpoints {
  constructor(
    private readonly endpoints: WebhookEndpointRepository,
    private readonly settings: WebhookSettingsRepository,
    private readonly cipher: SecretCipher,
    private readonly clock: Clock = () => new Date(),
  ) {}

  list(): Promise<WebhookEndpoint[]> {
    return this.endpoints.list();
  }

  async get(id: string): Promise<WebhookEndpoint> {
    const endpoint = await this.endpoints.find(id);
    if (!endpoint) {
      throw new WebhookEndpointNotFoundError();
    }
    return endpoint;
  }

  async create(input: CreateWebhookEndpointInput): Promise<WebhookEndpointWithSecret> {
    if ((await this.endpoints.count()) >= WEBHOOK_ENDPOINTS_MAX) {
      throw new WebhookEndpointsLimitError(WEBHOOK_ENDPOINTS_MAX);
    }
    const { allowPrivateAddresses } = await this.settings.get();
    const now = this.clock();
    const secret = generateSigningSecret();
    const endpoint = WebhookEndpoint.create({
      id: generateId(WEBHOOK_ENDPOINT_ID_PREFIX, now.getTime()),
      url: assertEndpointUrl(input.url, allowPrivateAddresses),
      description: input.description,
      eventTypes: input.eventTypes,
      encryptedSecret: this.cipher.encrypt(secret),
      now,
    });
    await this.endpoints.save(endpoint);
    return { endpoint, secret };
  }

  async update(id: string, input: UpdateWebhookEndpointInput): Promise<WebhookEndpoint> {
    const endpoint = await this.get(id);
    const url =
      input.url === undefined
        ? undefined
        : assertEndpointUrl(input.url, (await this.settings.get()).allowPrivateAddresses);
    endpoint.change({ ...input, url }, this.clock());
    await this.endpoints.save(endpoint);
    return endpoint;
  }

  // The previous secret stops signing at once: the consumer installs the new one first.
  async rotateSecret(id: string): Promise<WebhookEndpointWithSecret> {
    const endpoint = await this.get(id);
    const secret = generateSigningSecret();
    endpoint.rotateSecret(this.cipher.encrypt(secret), this.clock());
    await this.endpoints.save(endpoint);
    return { endpoint, secret };
  }

  async delete(id: string): Promise<void> {
    if (!(await this.endpoints.delete(id))) {
      throw new WebhookEndpointNotFoundError();
    }
  }
}
