import { Collection } from '../domain/collection.js';
import type { CollectionRepository } from './data.types.js';

// In-memory collections for the application tests.
export class InMemoryCollections implements CollectionRepository {
  readonly saved = new Map<string, Collection>();

  async list(): Promise<Collection[]> {
    return [...this.saved.values()].toSorted((a, b) => a.key.localeCompare(b.key));
  }

  async findByKey(key: string): Promise<Collection | null> {
    const collection = this.saved.get(key);
    return collection ? Collection.restore(collection.toState()) : null;
  }

  async insert(
    collection: Collection,
    limit: number,
  ): Promise<'saved' | 'key_taken' | 'limit_reached'> {
    if (this.saved.has(collection.key)) {
      return 'key_taken';
    }
    if (this.saved.size >= limit) {
      return 'limit_reached';
    }
    this.saved.set(collection.key, Collection.restore(collection.toState()));
    return 'saved';
  }

  async save(collection: Collection, expectedVersion: number): Promise<'saved' | 'conflict'> {
    if (this.saved.get(collection.key)?.version !== expectedVersion) {
      return 'conflict';
    }
    this.saved.set(collection.key, Collection.restore(collection.toState()));
    return 'saved';
  }
}
