import type { z } from 'zod';
import type { collectionResponseSchema, defineCollectionSchema } from './data.schemas.js';

export type DefineCollectionBody = z.output<typeof defineCollectionSchema>;
export type CollectionResponse = z.output<typeof collectionResponseSchema>;
