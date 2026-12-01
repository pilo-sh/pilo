import type {
  ProviderConfigurationRepository,
  SalesStore,
  SubscriptionProvider,
} from './billing.types.js';

// The payment provider of an organization's paid subscriptions, by catalog subscription (#215:
// the admin's customer detail).
export class ListSubscriptionProviders {
  constructor(
    private readonly sales: SalesStore,
    private readonly configurations: ProviderConfigurationRepository,
  ) {}

  async execute(organizationId: string): Promise<SubscriptionProvider[]> {
    const subscriptions = await this.sales.forOrganization(organizationId, (sales) =>
      sales.listSubscriptions(),
    );
    // Read after the organization's lock is released: never a second connection under it.
    const providers = new Map<string, string>();
    for (const configurationId of new Set(
      subscriptions.map((subscription) => subscription.toState().providerConfigurationId),
    )) {
      // oxlint-disable-next-line no-await-in-loop -- one or two configurations per instance
      const configuration = await this.configurations.findById(configurationId);
      if (configuration) {
        providers.set(configurationId, configuration.provider);
      }
    }
    return subscriptions.flatMap((subscription) => {
      const { catalogSubscriptionId, providerConfigurationId } = subscription.toState();
      const provider = providers.get(providerConfigurationId);
      return catalogSubscriptionId && provider ? [{ catalogSubscriptionId, provider }] : [];
    });
  }
}
