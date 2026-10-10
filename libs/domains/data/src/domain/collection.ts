import {
  COLLECTION_KEY_PATTERN,
  INSTANCE_DEFAULT_MAX_RECORDS,
  MAX_FIELDS,
} from './data.constants.js';
import type {
  CollectionDefinition,
  CollectionInput,
  CollectionState,
  FieldDefinition,
} from './data.types.js';
import { CollectionChangeRefusedError, DataInvalidError } from './errors.js';
import { assertAdditiveField, validField } from './field-definition.js';

// A collection of application records a SaaS defines for itself (ADR-014). Platform never
// interprets its fields; it enforces the definition's rules and its additive evolution.
export class Collection {
  private constructor(private state: CollectionState) {}

  static define(input: CollectionInput, now: Date): Collection {
    if (!COLLECTION_KEY_PATTERN.test(input.key)) {
      throw new DataInvalidError(
        'key starts with a lowercase letter, then lowercase letters, digits or "-" (41 at most)',
      );
    }
    return new Collection({
      ...validDefinition(input),
      version: 1,
      createdAt: now,
      updatedAt: now,
    });
  }

  static restore(state: CollectionState): Collection {
    return new Collection({ ...state });
  }

  // Applies a new statement of the definition. Returns false when nothing changes (the version
  // stays); refuses anything that is not additive (ADR-014 § 3).
  evolve(input: CollectionInput, now: Date): boolean {
    const next = validDefinition(input);
    const current = this.state;
    for (const property of ['owner', 'onePerOwner', 'policy'] as const) {
      if (current[property] !== next[property]) {
        throw new CollectionChangeRefusedError(`${property} cannot change`);
      }
    }
    if (current.audited && !next.audited) {
      throw new CollectionChangeRefusedError('audited cannot be turned off');
    }
    if (current.deprecated && !next.deprecated) {
      throw new CollectionChangeRefusedError('a deprecated collection stays deprecated');
    }
    for (const [name, field] of Object.entries(current.fields)) {
      const kept = next.fields[name];
      if (!kept) {
        throw new CollectionChangeRefusedError(`field "${name}" cannot be removed`);
      }
      assertAdditiveField(name, field, kept);
    }
    const added = Object.entries(next.fields).filter(([name]) => !(name in current.fields));
    const required = added.find(([, field]) => field.required);
    if (required) {
      throw new CollectionChangeRefusedError(`new field "${required[0]}" must be optional`);
    }
    const {
      version: _version,
      createdAt: _createdAt,
      updatedAt: _updatedAt,
      ...definition
    } = current;
    if (sameDefinition(definition, next)) {
      return false;
    }
    this.state = { ...current, ...next, version: current.version + 1, updatedAt: now };
    return true;
  }

  get key(): string {
    return this.state.key;
  }

  get version(): number {
    return this.state.version;
  }

  // A deprecated collection takes no new record nor key (ADR-014, decided for version 1).
  get deprecated(): boolean {
    return this.state.deprecated;
  }

  toState(): CollectionState {
    return { ...this.state, fields: { ...this.state.fields } };
  }
}

function validDefinition(input: CollectionInput): CollectionDefinition {
  if (input.policy !== 'service') {
    throw new DataInvalidError('policy must be "service"');
  }
  if (input.onePerOwner && input.owner === 'instance') {
    throw new DataInvalidError('onePerOwner is for organization or project collections');
  }
  // A collection only lowers the instance's default (ADR-014 § 2), on definition as on evolution.
  const maxRecords = input.maxRecords ?? INSTANCE_DEFAULT_MAX_RECORDS;
  if (
    !Number.isInteger(maxRecords) ||
    maxRecords < 1 ||
    maxRecords > INSTANCE_DEFAULT_MAX_RECORDS
  ) {
    throw new DataInvalidError(
      `maxRecords is an integer between 1 and the instance default, ${INSTANCE_DEFAULT_MAX_RECORDS}`,
    );
  }
  const entries = Object.entries(input.fields);
  if (entries.length === 0 || entries.length > MAX_FIELDS) {
    throw new DataInvalidError(`a collection has between 1 and ${MAX_FIELDS} fields`);
  }
  const fields: Record<string, FieldDefinition> = {};
  for (const [name, field] of entries) {
    fields[name] = validField(name, field);
  }
  return {
    key: input.key,
    owner: input.owner,
    onePerOwner: input.onePerOwner,
    policy: input.policy,
    audited: input.audited,
    deprecated: input.deprecated,
    maxRecords,
    fields,
  };
}

function sameDefinition(current: CollectionDefinition, next: CollectionDefinition): boolean {
  const { fields: currentFields, ...currentRest } = current;
  const { fields: nextFields, ...nextRest } = next;
  return (
    JSON.stringify(sorted(currentRest)) === JSON.stringify(sorted(nextRest)) &&
    JSON.stringify(sorted(currentFields, true)) === JSON.stringify(sorted(nextFields, true))
  );
}

// A comparable form: keys sorted, and each field's keys and enum values sorted too.
function sorted(value: object, fields = false): unknown {
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [
        key,
        fields
          ? sorted({
              ...(item as FieldDefinition),
              values: (item as FieldDefinition).values?.toSorted(),
            })
          : item,
      ]),
  );
}
