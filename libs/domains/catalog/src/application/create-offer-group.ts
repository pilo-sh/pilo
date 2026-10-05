import { generateId } from '@pilo-platform/ids';
import { OFFER_GROUP_ID_PREFIX } from '../domain/catalog.constants.js';
import { OfferGroupKeyTakenError } from '../domain/errors.js';
import { OfferGroup } from '../domain/offer-group.js';
import type { Clock, CreateOfferGroupInput, OfferGroupRepository } from './catalog.types.js';

export class CreateOfferGroup {
  constructor(
    private readonly groups: OfferGroupRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CreateOfferGroupInput): Promise<OfferGroup> {
    const group = OfferGroup.create({
      id: generateId(OFFER_GROUP_ID_PREFIX),
      ...input,
      now: this.clock(),
    });
    if ((await this.groups.insert(group)) === 'key_taken') {
      throw new OfferGroupKeyTakenError();
    }
    return group;
  }
}
