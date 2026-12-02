import type { WebhookSettingsState } from '../domain/webhooks.types.js';
import type { Clock, WebhookSettingsRepository } from './webhooks.types.js';

// The instance's webhook settings (ADR-018 § 4). Turning private addresses off does not remove
// endpoints registered meanwhile: deliveries refuse their addresses.
export class ManageWebhookSettings {
  constructor(
    private readonly settings: WebhookSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  get(): Promise<WebhookSettingsState> {
    return this.settings.get();
  }

  async update(input: { allowPrivateAddresses: boolean }): Promise<WebhookSettingsState> {
    const next = { allowPrivateAddresses: input.allowPrivateAddresses, updatedAt: this.clock() };
    await this.settings.save(next);
    return next;
  }
}
