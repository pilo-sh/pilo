// Application data (ADR-014): the limits and vocabulary of collection definitions.

// No dot, so a data scope (`data.<collection>.read`) parses unambiguously (ADR-014 § 5).
export const COLLECTION_KEY_PATTERN = /^[a-z][a-z0-9-]{0,40}$/;
// A field name is also a lookup query parameter (`?{field}={value}`, ADR-014 § 6).
export const FIELD_NAME_PATTERN = /^[a-z][a-zA-Z0-9_]{0,39}$/;
// The records listing's own query parameters: no field takes their names, so a lookup is never
// ambiguous (ADR-014 § 6).
export const RESERVED_FIELD_NAMES = ['owner', 'cursor', 'limit'] as const;

export const OWNER_KINDS = ['instance', 'organization', 'project'] as const;
// Version 1 has one policy: runtime keys holding the collection's scopes only (ADR-014 § 4).
export const COLLECTION_POLICIES = ['service'] as const;
export const FIELD_TYPES = ['string', 'integer', 'boolean', 'timestamp', 'enum'] as const;

export const MAX_COLLECTIONS = 100;
export const MAX_FIELDS = 50;
export const RECORD_MAX_BYTES = 16 * 1024;
// A unique or indexed value, in canonical form, fits in a B-tree entry with room to spare
// (ADR-014 § 2); a string field that is unique or indexed declares a maxLength within it.
export const INDEXED_VALUE_MAX_BYTES = 256;
export const INDEXED_STRING_MAX_LENGTH = 256;
// Patterns use RE2 syntax and run in linear time (ADR-014 § 1); their length is a secondary guard.
export const PATTERN_MAX_LENGTH = 200;
// The instance's records-per-collection default, which a collection may only lower (ADR-014 § 2).
// Version 1 has no setting to change it: it is the same for every instance.
export const INSTANCE_DEFAULT_MAX_RECORDS = 100_000;
