import { Collection } from '../domain/collection.js';
import { MAX_COLLECTIONS } from '../domain/data.constants.js';
import type { CollectionInput } from '../domain/data.types.js';
import { CollectionConcurrentChangeError, CollectionLimitReachedError } from '../domain/errors.js';
import type { Clock, CollectionRepository, DefinedCollection } from './data.types.js';

// Defines a collection, or evolves it additively when it exists (ADR-014 §§ 1, 3). Stating the
// same definition again changes nothing. Two admins changing one collection at once never
// overwrite each other: the second is refused and reads it again.
export class DefineCollection {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CollectionInput): Promise<DefinedCollection> {
    const existing = await this.collections.findByKey(input.key);
    if (!existing) {
      const collection = Collection.define(input, this.clock());
      const inserted = await this.collections.insert(collection, MAX_COLLECTIONS);
      if (inserted === 'limit_reached') {
        throw new CollectionLimitReachedError(MAX_COLLECTIONS);
      }
      if (inserted === 'key_taken') {
        throw new CollectionConcurrentChangeError();
      }
      return { collection, created: true };
    }
    const storedVersion = existing.version;
    if (
      existing.evolve(input, this.clock()) &&
      (await this.collections.save(existing, storedVersion)) === 'conflict'
    ) {
      throw new CollectionConcurrentChangeError();
    }
    return { collection: existing, created: false };
  }
}
