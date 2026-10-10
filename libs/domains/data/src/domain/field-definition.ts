import {
  FIELD_NAME_PATTERN,
  INDEXED_STRING_MAX_LENGTH,
  INDEXED_VALUE_MAX_BYTES,
  PATTERN_MAX_LENGTH,
  RESERVED_FIELD_NAMES,
} from './data.constants.js';
import type { FieldDefinition } from './data.types.js';
import { CollectionChangeRefusedError, DataInvalidError } from './errors.js';
import { compilePattern } from './field-pattern.js';

// Checks one field on its own (ADR-014 §§ 1–2) and returns it in its stored form: only the
// properties of its type, enum values in the order given.
export function validField(name: string, field: FieldDefinition): FieldDefinition {
  if (!FIELD_NAME_PATTERN.test(name)) {
    throw new DataInvalidError(
      `field "${name}": a name starts with a lowercase letter, then letters, digits or "_" (40 at most)`,
    );
  }
  if ((RESERVED_FIELD_NAMES as readonly string[]).includes(name)) {
    throw new DataInvalidError(
      `field "${name}": ${RESERVED_FIELD_NAMES.join(', ')} are reserved for the records listing`,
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
    return { ...base, values: validEnumValues(name, field) };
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
  if (pattern.length === 0 || pattern.length > PATTERN_MAX_LENGTH) {
    throw new DataInvalidError(
      `field "${name}": a pattern has between 1 and ${PATTERN_MAX_LENGTH} characters`,
    );
  }
  try {
    compilePattern(pattern);
  } catch {
    throw new DataInvalidError(
      `field "${name}": the pattern is not a valid RE2 regular expression (no backreference nor lookaround)`,
    );
  }
  return maxLength === undefined ? { pattern } : { maxLength, pattern };
}

function validEnumValues(name: string, field: FieldDefinition): string[] {
  const values = field.values;
  if (!values || values.length === 0) {
    throw new DataInvalidError(`field "${name}": an enum lists at least one value`);
  }
  if (new Set(values).size !== values.length) {
    throw new DataInvalidError(`field "${name}": enum values are distinct`);
  }
  // A unique or indexed enum value is a key row value (ADR-014 § 2).
  const keyed = field.unique || field.indexed;
  if (keyed && values.some((value) => Buffer.byteLength(value, 'utf8') > INDEXED_VALUE_MAX_BYTES)) {
    throw new DataInvalidError(
      `field "${name}": a unique or indexed enum value holds at most ${INDEXED_VALUE_MAX_BYTES} bytes`,
    );
  }
  return [...values];
}

// What an existing field may become (ADR-014 § 3): a larger maxLength and more enum values.
// Anything else, `auditable` included, needs a new collection.
export function assertAdditiveField(
  name: string,
  current: FieldDefinition,
  next: FieldDefinition,
): void {
  const refuse = (what: string) => {
    throw new CollectionChangeRefusedError(`field "${name}": ${what} cannot change`);
  };
  for (const property of [
    'type',
    'required',
    'unique',
    'indexed',
    'auditable',
    'pattern',
  ] as const) {
    if (current[property] !== next[property]) {
      refuse(property);
    }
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
