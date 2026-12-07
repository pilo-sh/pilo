import { withoutApplication } from '@pilo/database';
import { Collection } from '../domain/collection.js';
import type { CollectionRow } from './data.types.js';

export function toCollection(row: CollectionRow): Collection {
  return Collection.restore(withoutApplication(row));
}

export function toCollectionRow(collection: Collection): Omit<CollectionRow, 'applicationId'> {
  return collection.toState();
}
