// Application data (ADR-014): the limits and vocabulary of collection definitions.

// No dot, so a data scope (`data.<collection>.read`) parses unambiguously (ADR-014 § 5).
export const COLLECTION_KEY_PATTERN = /^[a-z][a-z0-9-]{0,40}$/;
export const FIELD_NAME_PATTERN = /^[a-z][a-zA-Z0-9_]{0,39}$/;
export const ENUM_VALUE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

export const OWNER_KINDS = ['instance', 'organization', 'project'] as const;
// Version 1 has one policy: runtime keys holding the collection's scopes only (ADR-014 § 4).
export const COLLECTION_POLICIES = ['service'] as const;
export const FIELD_TYPES = ['string', 'integer', 'boolean', 'timestamp', 'enum'] as const;

export const MAX_COLLECTIONS = 100;
export const MAX_FIELDS = 50;
export const MAX_ENUM_VALUES = 100;
export const RECORD_MAX_BYTES = 16 * 1024;
// Within a record's size; a longer string is never needed in one field.
export const STRING_MAX_LENGTH = 4096;
// A unique or indexed value, in canonical form, fits in a B-tree entry with room to spare
// (ADR-014 § 2); a string field that is unique or indexed declares a maxLength within it.
export const INDEXED_VALUE_MAX_BYTES = 256;
export const INDEXED_STRING_MAX_LENGTH = 256;
// A pattern runs on every write: short, and only on a string of bounded length.
export const PATTERN_MAX_LENGTH = 200;
// Records per collection: Platform's default, which a definition may lower, within a hard
// maximum (ADR-014 § 2).
export const DEFAULT_MAX_RECORDS = 100_000;
export const MAX_RECORDS_LIMIT = 1_000_000;
