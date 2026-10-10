import type { Collection } from '../domain/collection.js';
import type { CollectionRepository } from './data.types.js';

export class ListCollections {
  constructor(private readonly collections: CollectionRepository) {}

  execute(): Promise<Collection[]> {
    return this.collections.list();
  }
}
