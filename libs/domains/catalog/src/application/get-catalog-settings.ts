import type {
  CatalogSettingsRepository,
  CatalogSettingsView,
  OfferRepository,
} from './catalog.types.js';

export class GetCatalogSettings {
  constructor(
    private readonly settings: CatalogSettingsRepository,
    private readonly offers: OfferRepository,
  ) {}

  async execute(): Promise<CatalogSettingsView> {
    const settings = await this.settings.get();
    const offerId = settings.defaultPlan?.offerId;
    const offer = offerId ? await this.offers.findById(offerId) : null;
    return { settings, defaultPlanOfferKey: offer?.key ?? null };
  }
}
