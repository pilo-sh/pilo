import {
  OfferNotFoundError,
  RevisionNotFoundError,
  TranslationNotFoundError,
} from '../domain/errors.js';
import type {
  OfferRepository,
  OfferRevisionRepository,
  OfferTranslationRepository,
  TranslationInput,
} from './catalog.types.js';

export class DeleteOfferTranslation {
  constructor(
    private readonly offers: OfferRepository,
    private readonly revisions: OfferRevisionRepository,
    private readonly translations: OfferTranslationRepository,
  ) {}

  async execute(input: TranslationInput): Promise<void> {
    const offer = await this.offers.findByKey(input.offerKey);
    const revision = offer ? await this.revisions.findByNumber(offer.id, input.revision) : null;
    if (!offer) {
      throw new OfferNotFoundError();
    }
    if (!revision) {
      throw new RevisionNotFoundError();
    }
    if (!(await this.translations.delete(revision.id, input.locale))) {
      throw new TranslationNotFoundError();
    }
  }
}
