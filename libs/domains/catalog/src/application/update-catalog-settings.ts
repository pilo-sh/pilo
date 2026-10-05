import { CatalogInvalidError, OfferNotFoundError, PriceNotFoundError } from '../domain/errors.js';
import type {
  CatalogSettingsInput,
  CatalogSettingsRepository,
  CatalogSettingsView,
  Clock,
  OfferRepository,
  PriceRepository,
} from './catalog.types.js';

// Fields left out keep their value. The default plan is a recurring price of a plan offer.
export class UpdateCatalogSettings {
  constructor(
    private readonly settings: CatalogSettingsRepository,
    private readonly offers: OfferRepository,
    private readonly prices: PriceRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CatalogSettingsInput): Promise<CatalogSettingsView> {
    const settings = await this.settings.get();
    const { defaultPlan, ...timings } = input;
    let resolved: { offerId: string; priceId: string } | null | undefined;
    let offerKey: string | null | undefined;
    if (defaultPlan === null) {
      resolved = null;
      offerKey = null;
    } else if (defaultPlan !== undefined) {
      const offer = await this.offers.findByKey(defaultPlan.offerKey);
      if (!offer) {
        throw new OfferNotFoundError();
      }
      const price = await this.prices.findById(defaultPlan.priceId);
      if (!price || price.offerId !== offer.id) {
        throw new PriceNotFoundError();
      }
      if (offer.kind !== 'plan' || price.type !== 'recurring') {
        throw new CatalogInvalidError('The default plan is a recurring price of a plan offer');
      }
      resolved = { offerId: offer.id, priceId: price.id };
      offerKey = offer.key;
    }
    settings.change(
      { ...timings, ...(resolved === undefined ? {} : { defaultPlan: resolved }) },
      this.clock(),
    );
    await this.settings.save(settings);
    if (offerKey === undefined) {
      const offerId = settings.defaultPlan?.offerId;
      offerKey = offerId ? ((await this.offers.findById(offerId))?.key ?? null) : null;
    }
    return { settings, defaultPlanOfferKey: offerKey ?? null };
  }
}
