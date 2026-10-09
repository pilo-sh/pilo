import type { Collection } from '../domain/collection.js';

export type Clock = () => Date;

// Ports implemented by the infrastructure layer.

export interface CollectionRepository {
  list(): Promise<Collection[]>;
  findByKey(key: string): Promise<Collection | null>;
  // Adds a new collection while the instance holds fewer than `limit`.
  insert(collection: Collection, limit: number): Promise<'saved' | 'key_taken' | 'limit_reached'>;
  // Saves an evolution only if the stored version is still `expectedVersion`.
  save(collection: Collection, expectedVersion: number): Promise<'saved' | 'conflict'>;
}

export interface DefinedCollection {
  collection: Collection;
  created: boolean;
}
