import { Collection } from '../domain/collection.js';
import type { CollectionRow } from './data.types.js';

export function toCollection(row: CollectionRow): Collection {
  return Collection.restore(row);
}

export function toCollectionRow(collection: Collection): CollectionRow {
  return collection.toState();
}
