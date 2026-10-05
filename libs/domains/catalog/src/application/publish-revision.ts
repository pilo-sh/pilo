import { generateId } from '@pilo-platform/ids';
import { OFFER_REVISION_ID_PREFIX } from '../domain/catalog.constants.js';
import { OfferNotFoundError } from '../domain/errors.js';
import { OfferRevision } from '../domain/offer-revision.js';
import type {
  Clock,
  OfferInput,
  OfferRepository,
  OfferRevisionRepository,
} from './catalog.types.js';

// A new revision is offered to new customers; existing ones keep theirs until migrated.
export class PublishRevision {
  constructor(
    private readonly offers: OfferRepository,
    private readonly revisions: OfferRevisionRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: OfferInput & { offerKey: string }): Promise<OfferRevision> {
    const offer = await this.offers.findByKey(input.offerKey);
    if (!offer) {
      throw new OfferNotFoundError();
    }
    const now = this.clock();
    const existing = await this.revisions.listForOffer(offer.id);
    const knownTypes = await this.revisions.entitlementTypes();
    const revision = OfferRevision.create({
      id: generateId(OFFER_REVISION_ID_PREFIX),
      offerId: offer.id,
      number: Math.max(0, ...existing.map((candidate) => candidate.number)) + 1,
      entitlements: input.entitlements,
      allocations: input.allocations,
      knownTypes,
      now,
    });
    offer.publishRevision(revision.number, now);
    await this.revisions.publish(offer, revision);
    return revision;
  }
}
