import { HttpError } from '@pilo-platform/http';
import type { Collection } from '../../domain/collection.js';
import {
  CollectionChangeRefusedError,
  CollectionConcurrentChangeError,
  CollectionLimitReachedError,
  CollectionNotFoundError,
  DataInvalidError,
} from '../../domain/errors.js';
import { DATA_ERROR_CODES } from './data.constants.js';
import type { CollectionResponse } from './data.types.js';

export function toCollectionResponse(collection: Collection): CollectionResponse {
  const { createdAt, updatedAt, ...state } = collection.toState();
  return { ...state, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() };
}

export function toDataHttpError(error: unknown): unknown {
  const statuses: [new (...args: never[]) => Error, number, string][] = [
    [DataInvalidError, 400, DATA_ERROR_CODES.invalidRequest],
    [CollectionNotFoundError, 404, DATA_ERROR_CODES.collectionNotFound],
    [CollectionChangeRefusedError, 409, DATA_ERROR_CODES.collectionChangeRefused],
    [CollectionConcurrentChangeError, 409, DATA_ERROR_CODES.collectionConflict],
    [CollectionLimitReachedError, 422, DATA_ERROR_CODES.collectionLimitReached],
  ];
  const match = statuses.find(([type]) => error instanceof type);
  return match && error instanceof Error ? new HttpError(match[1], match[2], error.message) : error;
}
