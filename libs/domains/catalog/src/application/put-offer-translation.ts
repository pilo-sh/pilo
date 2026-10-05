import { OfferNotFoundError, RevisionNotFoundError } from '../domain/errors.js';
import { OfferTranslation } from '../domain/offer-translation.js';
import type {
  CatalogSettingsRepository,
  Clock,
  OfferRepository,
  OfferRevisionRepository,
  OfferTranslationRepository,
  TranslationWrite,
} from './catalog.types.js';

// Writes or corrects how a revision is described in a locale; no new revision is needed.
export class PutOfferTranslation {
  constructor(
    private readonly offers: OfferRepository,
    private readonly revisions: OfferRevisionRepository,
    private readonly translations: OfferTranslationRepository,
    private readonly settings: CatalogSettingsRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: TranslationWrite): Promise<OfferTranslation> {
    const offer = await this.offers.findByKey(input.offerKey);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    const revision = await this.revisions.findByNumber(offer.id, input.revision);
    if (!revision) {
      throw new RevisionNotFoundError();
    }
    (await this.settings.get()).assertSupported(input.locale);
    const translation = OfferTranslation.write({
      revisionId: revision.id,
      locale: input.locale,
      content: input.content,
      now: this.clock(),
    });
    await this.translations.put(translation);
    return translation;
  }
}
