import type { OutboundGate } from '@pilo/outbound';
import type { WebhookSettingsRepository } from '../application/webhooks.types.js';
import type { WebhookSettingsState } from '../domain/webhooks.types.js';

// The instance's webhook settings as the instance's outbound policy lets them apply: where
// private addresses are always refused (an operated instance), a stored `allowPrivateAddresses`
// reads as false, for registration, delivery and the admin alike. The stored value is untouched.
export class GatedWebhookSettings implements WebhookSettingsRepository {
  constructor(
    private readonly stored: WebhookSettingsRepository,
    private readonly gate: OutboundGate,
  ) {}

  async get(): Promise<WebhookSettingsState> {
    const state = await this.stored.get();
    return {
      ...state,
      allowPrivateAddresses: this.gate.allowsPrivate(state.allowPrivateAddresses),
    };
  }

  save(settings: WebhookSettingsState): Promise<void> {
    return this.stored.save(settings);
  }
}
