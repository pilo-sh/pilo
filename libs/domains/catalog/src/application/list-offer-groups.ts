import type { OfferGroup } from '../domain/offer-group.js';
import type { OfferGroupRepository } from './catalog.types.js';

export class ListOfferGroups {
  constructor(private readonly groups: OfferGroupRepository) {}

  execute(): Promise<OfferGroup[]> {
    return this.groups.list();
  }
}
