import type { COLLECTION_POLICIES, FIELD_TYPES, OWNER_KINDS } from './data.constants.js';

export type OwnerKind = (typeof OWNER_KINDS)[number];
export type CollectionPolicy = (typeof COLLECTION_POLICIES)[number];
export type FieldType = (typeof FIELD_TYPES)[number];

// One field of a collection. `maxLength` and `pattern` belong to strings, `values` to enums.
export interface FieldDefinition {
  type: FieldType;
  required: boolean;
  unique: boolean;
  indexed: boolean;
  auditable: boolean;
  maxLength?: number;
  pattern?: string;
  values?: string[];
}

// What an admin states about a collection; the key comes from the route.
export interface CollectionInput {
  key: string;
  owner: OwnerKind;
  onePerOwner: boolean;
  policy: CollectionPolicy;
  audited: boolean;
  deprecated: boolean;
  maxRecords?: number;
  fields: Record<string, FieldDefinition>;
}

export interface CollectionState extends Omit<CollectionInput, 'maxRecords'> {
  maxRecords: number;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

// A collection's definition, without its version and dates.
export type CollectionDefinition = Omit<CollectionState, 'version' | 'createdAt' | 'updatedAt'>;
