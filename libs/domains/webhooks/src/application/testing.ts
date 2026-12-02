import type { SecretCipher } from '@pilo/encryption';
import { WebhookEndpoint } from '../domain/webhook-endpoint.js';
import type { WebhookEndpointState, WebhookSettingsState } from '../domain/webhooks.types.js';
import type { WebhookEndpointRepository, WebhookSettingsRepository } from './webhooks.types.js';

export class InMemoryWebhookEndpoints implements WebhookEndpointRepository {
  readonly rows = new Map<string, WebhookEndpointState>();

  async list() {
    return [...this.rows.values()]
      .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
      .map((row) => WebhookEndpoint.restore(row));
  }

  async find(id: string) {
    const row = this.rows.get(id);
    return row ? WebhookEndpoint.restore(row) : null;
  }

  async count() {
    return this.rows.size;
  }

  async save(endpoint: WebhookEndpoint) {
    this.rows.set(endpoint.id, endpoint.toState());
  }

  async delete(id: string) {
    return this.rows.delete(id);
  }
}

export class InMemoryWebhookSettings implements WebhookSettingsRepository {
  state: WebhookSettingsState = { allowPrivateAddresses: false, updatedAt: null };

  async get() {
    return { ...this.state };
  }

  async save(settings: WebhookSettingsState) {
    this.state = { ...settings };
  }
}

// Reversible, visibly not the plaintext.
export class ReversibleCipher implements SecretCipher {
  encrypt(plaintext: string): string {
    return `enc:${plaintext.split('').toReversed().join('')}`;
  }

  decrypt(ciphertext: string): string {
    return ciphertext.slice('enc:'.length).split('').toReversed().join('');
  }
}
