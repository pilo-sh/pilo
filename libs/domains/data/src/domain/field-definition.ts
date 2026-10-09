import {
  ENUM_VALUE_PATTERN,
  FIELD_NAME_PATTERN,
  INDEXED_STRING_MAX_LENGTH,
  MAX_ENUM_VALUES,
  PATTERN_MAX_LENGTH,
  STRING_MAX_LENGTH,
} from './data.constants.js';
import type { FieldDefinition } from './data.types.js';
import { CollectionChangeRefusedError, DataInvalidError } from './errors.js';

// Checks one field on its own (ADR-014 §§ 1–2) and returns it in its stored form: only the
// properties of its type, enum values in the order given.
export function validField(name: string, field: FieldDefinition): FieldDefinition {
  if (!FIELD_NAME_PATTERN.test(name)) {
    throw new DataInvalidError(
      `field "${name}": a name starts with a lowercase letter, then letters, digits or "_" (40 at most)`,
    );
  }
  const base = {
    type: field.type,
    required: field.required,
    unique: field.unique,
    indexed: field.indexed,
    auditable: field.auditable,
  };
  if (field.type === 'string') {
    return { ...base, ...validString(name, field) };
  }
  if (field.maxLength !== undefined || field.pattern !== undefined) {
    throw new DataInvalidError(`field "${name}": maxLength and pattern are for strings only`);
  }
  if (field.type === 'enum') {
    return { ...base, values: validEnumValues(name, field.values) };
  }
  if (field.values !== undefined) {
    throw new DataInvalidError(`field "${name}": values are for enums only`);
  }
  return base;
}

function validString(
  name: string,
  field: FieldDefinition,
): Pick<FieldDefinition, 'maxLength' | 'pattern'> {
  if (field.values !== undefined) {
    throw new DataInvalidError(`field "${name}": values are for enums only`);
  }
  const { maxLength, pattern } = field;
  if (maxLength !== undefined && (!Number.isInteger(maxLength) || maxLength < 1)) {
    throw new DataInvalidError(`field "${name}": maxLength is a positive integer`);
  }
  if (maxLength !== undefined && maxLength > STRING_MAX_LENGTH) {
    throw new DataInvalidError(`field "${name}": maxLength is at most ${STRING_MAX_LENGTH}`);
  }
  // A unique or indexed value stays within INDEXED_VALUE_MAX_BYTES (ADR-014 § 2).
  if (
    (field.unique || field.indexed) &&
    (maxLength === undefined || maxLength > INDEXED_STRING_MAX_LENGTH)
  ) {
    throw new DataInvalidError(
      `field "${name}": a unique or indexed string declares a maxLength of at most ${INDEXED_STRING_MAX_LENGTH}`,
    );
  }
  if (pattern === undefined) {
    return maxLength === undefined ? {} : { maxLength };
  }
  // A pattern runs on every write: it is short and applies to a bounded string only.
  if (maxLength === undefined) {
    throw new DataInvalidError(`field "${name}": a string with a pattern declares a maxLength`);
  }
  if (pattern.length === 0 || pattern.length > PATTERN_MAX_LENGTH) {
    throw new DataInvalidError(
      `field "${name}": a pattern has between 1 and ${PATTERN_MAX_LENGTH} characters`,
    );
  }
  try {
    new RegExp(pattern, 'u').test('');
  } catch {
    throw new DataInvalidError(`field "${name}": the pattern is not a valid regular expression`);
  }
  return { maxLength, pattern };
}

function validEnumValues(name: string, values: string[] | undefined): string[] {
  if (!values || values.length === 0 || values.length > MAX_ENUM_VALUES) {
    throw new DataInvalidError(
      `field "${name}": an enum lists between 1 and ${MAX_ENUM_VALUES} values`,
    );
  }
  if (new Set(values).size !== values.length) {
    throw new DataInvalidError(`field "${name}": enum values are distinct`);
  }
  const invalid = values.find((value) => !ENUM_VALUE_PATTERN.test(value));
  if (invalid !== undefined) {
    throw new DataInvalidError(
      `field "${name}": enum value "${invalid}" uses letters, digits, "_", "." or "-" (64 at most)`,
    );
  }
  return [...values];
}

// What an existing field may become (ADR-014 § 3): a larger maxLength, more enum values, and
// auditable turned on, like a collection's `audited`. Anything else needs a new collection.
export function assertAdditiveField(
  name: string,
  current: FieldDefinition,
  next: FieldDefinition,
): void {
  const refuse = (what: string) => {
    throw new CollectionChangeRefusedError(`field "${name}": ${what} cannot change`);
  };
  for (const property of ['type', 'required', 'unique', 'indexed', 'pattern'] as const) {
    if (current[property] !== next[property]) {
      refuse(property);
    }
  }
  if (current.auditable && !next.auditable) {
    throw new CollectionChangeRefusedError(`field "${name}": auditable cannot be turned off`);
  }
  if (
    current.maxLength !== next.maxLength &&
    (current.maxLength === undefined ||
      next.maxLength === undefined ||
      next.maxLength < current.maxLength)
  ) {
    throw new CollectionChangeRefusedError(`field "${name}": maxLength can only grow`);
  }
  const removed = (current.values ?? []).find((value) => !next.values?.includes(value));
  if (removed !== undefined) {
    throw new CollectionChangeRefusedError(
      `field "${name}": enum value "${removed}" cannot be removed`,
    );
  }
}
