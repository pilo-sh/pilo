import type { Collection } from '../domain/collection.js';
import { CollectionNotFoundError } from '../domain/errors.js';
import type { CollectionRepository } from './data.types.js';

export class GetCollection {
  constructor(private readonly collections: CollectionRepository) {}

  async execute(key: string): Promise<Collection> {
    const collection = await this.collections.findByKey(key);
    if (!collection) {
      throw new CollectionNotFoundError();
    }
    return collection;
  }
}
