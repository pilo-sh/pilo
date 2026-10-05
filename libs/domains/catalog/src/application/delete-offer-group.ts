import { OfferGroupInUseError, OfferGroupNotFoundError } from '../domain/errors.js';
import type { OfferGroupRepository } from './catalog.types.js';

// Only an empty group can be deleted.
export class DeleteOfferGroup {
  constructor(private readonly groups: OfferGroupRepository) {}

  async execute(input: { groupKey: string }): Promise<void> {
    const group = await this.groups.findByKey(input.groupKey);
    if (!group) {
      throw new OfferGroupNotFoundError();
    }
    if (await this.groups.hasOffers(group.id)) {
      throw new OfferGroupInUseError();
    }
    await this.groups.delete(group.id);
  }
}
