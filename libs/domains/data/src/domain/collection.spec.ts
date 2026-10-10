import { describe, expect, it } from 'vitest';
import { Collection } from './collection.js';
import type { CollectionInput, FieldDefinition } from './data.types.js';
import { CollectionChangeRefusedError, DataInvalidError } from './errors.js';
import { matchesPattern } from './field-pattern.js';

const now = new Date('2026-10-09T10:00:00.000Z');
const later = new Date('2026-10-10T10:00:00.000Z');
const field = (definition: Partial<FieldDefinition> & Pick<FieldDefinition, 'type'>) => ({
  required: false,
  unique: false,
  indexed: false,
  auditable: false,
  ...definition,
});

// ADR-014's example: Pilo's project → instance binding.
const projectInstances: CollectionInput = {
  key: 'project-instances',
  owner: 'project',
  onePerOwner: true,
  policy: 'service',
  audited: true,
  deprecated: false,
  fields: {
    instanceId: field({
      type: 'string',
      maxLength: 128,
      pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$',
      required: true,
      unique: true,
      auditable: true,
    }),
    state: field({
      type: 'enum',
      values: ['PROVISIONING', 'READY', 'FAILED'],
      required: true,
      auditable: true,
    }),
    operationId: field({ type: 'string', maxLength: 128, unique: true }),
  },
};
const define = (changes: Partial<CollectionInput> = {}) =>
  Collection.define({ ...projectInstances, ...changes }, now);
const withField = (name: string, definition: FieldDefinition) => ({
  fields: { ...projectInstances.fields, [name]: definition },
});
// One field changed or added, on top of the fields already stated.
const only = (name: string, definition: FieldDefinition) => ({ fields: { [name]: definition } });

describe('collection definition (ADR-014 §§ 1–2)', () => {
  it("defines ADR-014's example at version 1, with the default record limit", () => {
    expect(define().toState()).toMatchObject({
      key: 'project-instances',
      owner: 'project',
      onePerOwner: true,
      policy: 'service',
      audited: true,
      deprecated: false,
      maxRecords: 100_000,
      version: 1,
      createdAt: now,
      updatedAt: now,
      fields: { instanceId: { maxLength: 128, unique: true }, state: { type: 'enum' } },
    });
  });

  it('refuses invalid keys, owners and policies', () => {
    for (const key of ['Project', 'project.instances', '1project', `a${'b'.repeat(41)}`, '']) {
      expect(() => define({ key })).toThrow(DataInvalidError);
    }
    expect(define({ key: `a${'b'.repeat(40)}` }).key).toHaveLength(41);
    expect(() => define({ owner: 'instance' })).toThrow(/onePerOwner/);
    expect(define({ owner: 'instance', onePerOwner: false }).toState().owner).toBe('instance');
    expect(() => define({ policy: 'members' as never })).toThrow(/policy/);
  });

  it('bounds fields and records', () => {
    expect(() => define({ fields: {} })).toThrow(/between 1 and 50 fields/);
    const many = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [`f${index}`, field({ type: 'boolean' })]),
    );
    expect(() => define({ fields: many })).toThrow(/between 1 and 50 fields/);
    // A collection only lowers the instance's default (ADR-014 § 2).
    for (const maxRecords of [0, 1.5, 100_001, 1_000_000]) {
      expect(() => define({ maxRecords })).toThrow(/maxRecords/);
    }
    expect(define({ maxRecords: 10 }).toState().maxRecords).toBe(10);
  });

  it('checks field names and the properties of each type', () => {
    for (const name of ['Instance', '_x', 'a-b', `a${'b'.repeat(40)}`]) {
      expect(() => define(withField(name, field({ type: 'boolean' })))).toThrow(/name/);
    }
    expect(() => define(withField('n', field({ type: 'integer', maxLength: 3 })))).toThrow(
      /strings only/,
    );
    expect(() => define(withField('n', field({ type: 'boolean', values: ['a'] })))).toThrow(
      /enums only/,
    );
    expect(() => define(withField('n', field({ type: 'string', values: ['a'] })))).toThrow(
      /enums only/,
    );
    expect(() => define(withField('n', field({ type: 'enum' })))).toThrow(/at least one value/);
    expect(() => define(withField('n', field({ type: 'enum', values: ['a', 'a'] })))).toThrow(
      /distinct/,
    );
    for (const name of ['owner', 'cursor', 'limit']) {
      expect(() =>
        define(withField(name, field({ type: 'string', maxLength: 10, indexed: true }))),
      ).toThrow(/reserved for the records listing/);
    }
  });

  it('bounds unique and indexed strings, never at 64 characters (ADR-014 § 2)', () => {
    for (const property of ['unique', 'indexed'] as const) {
      expect(() => define(withField('n', field({ type: 'string', [property]: true })))).toThrow(
        /maxLength of at most 256/,
      );
      expect(() =>
        define(withField('n', field({ type: 'string', [property]: true, maxLength: 257 }))),
      ).toThrow(/maxLength of at most 256/);
      expect(
        define(
          withField('n', field({ type: 'string', [property]: true, maxLength: 256 })),
        ).toState().fields['n'],
      ).toMatchObject({ maxLength: 256 });
    }
  });

  it('adds no limit of its own: long strings, free enum values, many of them', () => {
    const fields = define({
      fields: {
        ...projectInstances.fields,
        notes: field({ type: 'string', maxLength: 8000 }),
        free: field({ type: 'string' }),
        step: field({
          type: 'enum',
          values: [
            'in progress',
            'à faire',
            ...Array.from({ length: 150 }, (_, index) => `v${index}`),
          ],
        }),
      },
    }).toState().fields;
    expect(fields['notes']).toMatchObject({ maxLength: 8000 });
    expect(fields['step']?.values).toHaveLength(152);
    // Only a unique or indexed enum value is bounded, as a key row value.
    expect(() =>
      define(withField('step', field({ type: 'enum', indexed: true, values: ['é'.repeat(129)] }))),
    ).toThrow(/at most 256 bytes/);
    expect(
      define(
        withField('step', field({ type: 'enum', indexed: true, values: ['a'.repeat(256)] })),
      ).toState().fields['step'],
    ).toMatchObject({ indexed: true });
  });

  it('accepts RE2 patterns only, evaluated in linear time', () => {
    expect(
      define(withField('n', field({ type: 'string', pattern: '^a$' }))).toState().fields['n'],
    ).toMatchObject({ pattern: '^a$' });
    for (const pattern of ['(', '(a)\\1', '(?=a)', '(?<!a)b']) {
      expect(() => define(withField('n', field({ type: 'string', pattern })))).toThrow(
        /not a valid RE2 regular expression/,
      );
    }
    // A pattern that backtracks catastrophically in a backtracking engine is harmless here.
    const pathological = '^(a+)+$';
    expect(
      define(withField('n', field({ type: 'string', pattern: pathological }))).toState().fields[
        'n'
      ],
    ).toMatchObject({ pattern: pathological });
    const startedAt = performance.now();
    expect(matchesPattern(pathological, `${'a'.repeat(10_000)}!`)).toBe(false);
    expect(performance.now() - startedAt).toBeLessThan(500);
    expect(matchesPattern('^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$', 'ins_x')).toBe(true);
    expect(matchesPattern('^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$', '_ins')).toBe(false);
    expect(() =>
      define(withField('n', field({ type: 'string', maxLength: 5, pattern: 'a'.repeat(201) }))),
    ).toThrow(/between 1 and 200/);
  });
});

describe('collection evolution (ADR-014 § 3)', () => {
  it('keeps the version when nothing changes, enum order included', () => {
    const collection = define();
    const reordered = withField(
      'state',
      field({
        type: 'enum',
        values: ['READY', 'FAILED', 'PROVISIONING'],
        required: true,
        auditable: true,
      }),
    );
    expect(collection.evolve({ ...projectInstances, ...reordered }, later)).toBe(false);
    expect(collection.toState()).toMatchObject({ version: 1, updatedAt: now });
  });

  it('accepts additive changes, each one a new version', () => {
    const collection = define({ audited: false });
    const steps: Partial<CollectionInput>[] = [
      only('region', field({ type: 'string', maxLength: 20, unique: true, indexed: true })),
      only(
        'state',
        field({
          type: 'enum',
          values: ['PROVISIONING', 'READY', 'FAILED', 'DELETED'],
          required: true,
          auditable: true,
        }),
      ),
      only('operationId', field({ type: 'string', maxLength: 200, unique: true })),
      { audited: true },
      { deprecated: true },
      { maxRecords: 5 },
    ];
    let input: CollectionInput = { ...projectInstances, audited: false };
    for (const [index, step] of steps.entries()) {
      input = Object.assign({}, input, step, {
        fields: Object.assign({}, input.fields, step.fields),
      });
      expect(collection.evolve(input, later)).toBe(true);
      expect(collection.version).toBe(index + 2);
    }
    expect(collection.toState()).toMatchObject({
      audited: true,
      deprecated: true,
      maxRecords: 5,
      updatedAt: later,
      createdAt: now,
    });
  });

  it('refuses what would leave records invalid or change who reaches them', () => {
    const refused: [string, Partial<CollectionInput>][] = [
      ['owner', { owner: 'organization' }],
      ['onePerOwner', { onePerOwner: false }],
      ['audited off', { audited: false }],
      ['removed field', { fields: { instanceId: projectInstances.fields['instanceId']! } }],
      ['new required field', withField('extra', field({ type: 'boolean', required: true }))],
      ['type', withField('operationId', field({ type: 'integer', unique: true }))],
      [
        'required',
        withField(
          'operationId',
          field({ type: 'string', maxLength: 128, unique: true, required: true }),
        ),
      ],
      ['unique', withField('operationId', field({ type: 'string', maxLength: 128 }))],
      [
        'indexed',
        withField(
          'operationId',
          field({ type: 'string', maxLength: 128, unique: true, indexed: true }),
        ),
      ],
      [
        'pattern',
        withField(
          'operationId',
          field({ type: 'string', maxLength: 128, unique: true, pattern: '^o' }),
        ),
      ],
      [
        'auditable on',
        withField(
          'operationId',
          field({ type: 'string', maxLength: 128, unique: true, auditable: true }),
        ),
      ],
      ['shorter', withField('operationId', field({ type: 'string', maxLength: 64, unique: true }))],
      [
        'auditable off',
        withField(
          'state',
          field({ type: 'enum', values: ['PROVISIONING', 'READY', 'FAILED'], required: true }),
        ),
      ],
      [
        'enum value removed',
        withField(
          'state',
          field({ type: 'enum', values: ['READY', 'FAILED'], required: true, auditable: true }),
        ),
      ],
    ];
    for (const [what, change] of refused) {
      const collection = define();
      expect(() => collection.evolve({ ...projectInstances, ...change }, later), what).toThrow(
        CollectionChangeRefusedError,
      );
      expect(collection.version, what).toBe(1);
    }
    const unbounded = define(withField('note', field({ type: 'string' })));
    expect(() =>
      unbounded.evolve(
        { ...projectInstances, ...withField('note', field({ type: 'string', maxLength: 10 })) },
        later,
      ),
    ).toThrow(/maxLength can only grow/);
    const deprecated = define({ deprecated: true });
    expect(() => deprecated.evolve(projectInstances, later)).toThrow(/stays deprecated/);
  });

  it('applies the definition rules to an evolution too', () => {
    // A collection's limit is never raised above the instance default, even later.
    const lowered = define({ maxRecords: 10 });
    expect(() => lowered.evolve({ ...projectInstances, maxRecords: 100_001 }, later)).toThrow(
      /maxRecords/,
    );
    expect(lowered.evolve({ ...projectInstances, maxRecords: 100_000 }, later)).toBe(true);
    expect(() =>
      define().evolve(
        { ...projectInstances, ...withField('x', field({ type: 'string', unique: true })) },
        later,
      ),
    ).toThrow(DataInvalidError);
  });
});
