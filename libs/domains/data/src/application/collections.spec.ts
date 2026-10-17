import { describe, expect, it } from 'vitest';
import type { CollectionInput } from '../domain/data.types.js';
import {
  CollectionChangeRefusedError,
  CollectionConcurrentChangeError,
  CollectionLimitReachedError,
  CollectionNotFoundError,
} from '../domain/errors.js';
import { DefineCollection } from './define-collection.js';
import { FindUsableCollections } from './find-usable-collections.js';
import { GetCollection } from './get-collection.js';
import { ListCollections } from './list-collections.js';
import { InMemoryCollections } from './testing.js';

const input = (key: string, changes: Partial<CollectionInput> = {}): CollectionInput => ({
  key,
  owner: 'organization',
  onePerOwner: false,
  policy: 'service',
  audited: false,
  deprecated: false,
  fields: {
    name: {
      type: 'string',
      maxLength: 50,
      required: true,
      unique: false,
      indexed: true,
      auditable: false,
    },
  },
  ...changes,
});

const setup = () => {
  const collections = new InMemoryCollections();
  return {
    collections,
    define: new DefineCollection(collections),
    get: new GetCollection(collections),
    list: new ListCollections(collections),
  };
};

describe('collections (ADR-014 §§ 1, 3)', () => {
  it('creates, restates without a new version, then evolves', async () => {
    const { define, get, list } = setup();
    expect(await define.execute(input('accounts'))).toMatchObject({ created: true });
    const restated = await define.execute(input('accounts'));
    expect(restated.created).toBe(false);
    expect(restated.collection.version).toBe(1);
    const evolved = await define.execute(input('accounts', { audited: true }));
    expect(evolved.collection.version).toBe(2);
    expect((await get.execute('accounts')).toState().audited).toBe(true);
    expect((await list.execute()).map(({ key }) => key)).toEqual(['accounts']);
  });

  it('refuses a change that is not additive, and keeps the stored definition', async () => {
    const { define, get } = setup();
    await define.execute(input('accounts', { audited: true }));
    await expect(define.execute(input('accounts'))).rejects.toThrow(CollectionChangeRefusedError);
    expect((await get.execute('accounts')).toState()).toMatchObject({ audited: true, version: 1 });
  });

  it('answers an unknown collection as not found', async () => {
    await expect(setup().get.execute('missing')).rejects.toThrow(CollectionNotFoundError);
  });

  it('holds at most 100 collections', async () => {
    const { define } = setup();
    for (let index = 0; index < 100; index++) {
      // oxlint-disable-next-line no-await-in-loop
      await define.execute(input(`c${index}`));
    }
    await expect(define.execute(input('one-more'))).rejects.toThrow(CollectionLimitReachedError);
    // Evolving an existing one is still possible.
    expect((await define.execute(input('c1', { audited: true }))).collection.version).toBe(2);
  });

  it('never lets two concurrent definitions overwrite each other', async () => {
    const { collections, define } = setup();
    await define.execute(input('accounts'));
    // Another admin saved version 2 between this one's read and write.
    const racing = new DefineCollection({
      ...collections,
      list: () => collections.list(),
      insert: (collection, limit) => collections.insert(collection, limit),
      findByKey: async (key) => {
        const read = await collections.findByKey(key);
        await define.execute(input('accounts', { maxRecords: 7 }));
        return read;
      },
      save: (collection, version) => collections.save(collection, version),
    });
    await expect(racing.execute(input('accounts', { audited: true }))).rejects.toThrow(
      CollectionConcurrentChangeError,
    );
    expect((await collections.findByKey('accounts'))?.toState()).toMatchObject({
      audited: false,
      maxRecords: 7,
      version: 2,
    });
  });
});

describe('usable collections (ADR-014 § 5)', () => {
  it('are the existing collections that are not deprecated', async () => {
    const { collections, define } = setup();
    await define.execute(input('notes'));
    await define.execute(input('archive', { deprecated: true }));
    const usable = new FindUsableCollections(collections);
    expect(await usable.execute(['notes', 'archive', 'missing', 'notes'])).toEqual([
      'notes',
      'notes',
    ]);
    expect(await usable.execute([])).toEqual([]);
  });
});
