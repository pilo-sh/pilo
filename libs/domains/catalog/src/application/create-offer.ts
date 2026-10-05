import { generateId } from '@pilo-platform/ids';
import { OFFER_ID_PREFIX, OFFER_REVISION_ID_PREFIX } from '../domain/catalog.constants.js';
import { OfferKeyTakenError } from '../domain/errors.js';
import { OfferRevision } from '../domain/offer-revision.js';
import { Offer } from '../domain/offer.js';
import type {
  Clock,
  CreateOfferInput,
  OfferRepository,
  OfferRevisionRepository,
  OfferView,
} from './catalog.types.js';

// Creates an offer with its first revision.
export class CreateOffer {
  constructor(
    private readonly offers: OfferRepository,
    private readonly revisions: OfferRevisionRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CreateOfferInput): Promise<OfferView> {
    const now = this.clock();
    const offer = Offer.create({
      id: generateId(OFFER_ID_PREFIX),
      key: input.key,
      name: input.name,
      kind: input.kind,
      now,
    });
    const revision = OfferRevision.create({
      id: generateId(OFFER_REVISION_ID_PREFIX),
      offerId: offer.id,
      number: 1,
      entitlements: input.entitlements,
      allocations: input.allocations,
      knownTypes: await this.revisions.entitlementTypes(),
      now,
    });
    if ((await this.offers.insert(offer, revision)) === 'key_taken') {
      throw new OfferKeyTakenError();
    }
    return { offer, revisions: [revision], prices: [] };
  }
}
