import { InvalidPageKeyError, pageSlice, walkPages, type PageRequest } from '@pilo/pagination';
import { testDatabaseUrl } from '@pilo/testing';
import { eq } from 'drizzle-orm';
import { date, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabaseConnection } from './database.js';
import { Keyset } from './keyset.js';

// A list of its own, so that what is read page by page is known to the row.
const probe = pgTable('keyset_probe', {
  id: text('id').primaryKey(),
  scope: text('scope').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull(),
  day: date('day', { mode: 'string' }).notNull(),
});

describe('a list read page by page in its query', () => {
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const byAge = new Keyset([
    { column: probe.createdAt, kind: 'instant' },
    { column: probe.id, kind: 'text' },
  ]);
  const newestFirst = new Keyset(
    [
      { column: probe.createdAt, kind: 'instant' },
      { column: probe.id, kind: 'text' },
    ],
    'desc',
  );
  const read = (keyset: Keyset, scope: string) => (request: PageRequest) =>
    keyset.readTable(db, request, { table: probe, id: probe.id, scope: eq(probe.scope, scope) });
  const idsOf = async (order: string, scope = 'a') =>
    (
      await pool.query<{ id: string }>(
        `select id from keyset_probe where scope = $1 order by ${order}`,
        [scope],
      )
    ).rows.map((row) => row.id);

  beforeAll(async () => {
    await pool.query(`
      drop table if exists keyset_probe;
      create table keyset_probe (
        id text primary key,
        scope text not null,
        created_at timestamptz not null,
        day date not null
      );
    `);
  });
  beforeEach(async () => {
    await pool.query('truncate table keyset_probe');
    // Ties on the instant, to the microsecond (two rows of the same millisecond that a
    // JavaScript date could not tell apart), and rows that share it exactly.
    await pool.query(`
      insert into keyset_probe (id, scope, created_at, day) values
        ('r_09', 'a', '2026-10-05T10:00:00.000001Z', '2026-10-05'),
        ('r_08', 'a', '2026-10-05T10:00:00.000002Z', '2026-10-05'),
        ('r_07', 'a', '2026-10-05T10:00:00.000002Z', '2026-10-06'),
        ('r_06', 'a', '2026-10-05T10:00:00.000900Z', '2026-10-06'),
        ('r_05', 'a', '2026-10-05T10:00:00.001000Z', '2026-10-07'),
        ('r_04', 'a', '2026-10-05T10:00:00.001000Z', '2026-10-07'),
        ('r_03', 'a', '2026-10-05T10:00:00.001000Z', '2026-10-08'),
        ('r_02', 'a', '2026-10-05T10:00:01Z', '2026-10-09'),
        ('r_01', 'a', '2026-10-06T10:00:00Z', '2026-10-10'),
        ('s_01', 'b', '2026-10-05T10:00:00.000002Z', '2026-10-05'),
        ('s_02', 'b', '2026-10-05T10:00:00.001000Z', '2026-10-05')
    `);
  });
  afterAll(async () => {
    await pool.query('drop table if exists keyset_probe');
    await pool.end();
  });

  it('answers every row once, in the order of the list, whatever the page size', async () => {
    const whole = await idsOf('created_at, id');
    expect(whole).toEqual(['r_09', 'r_07', 'r_08', 'r_06', 'r_03', 'r_04', 'r_05', 'r_02', 'r_01']);
    for (const limit of [1, 2, 3, 4, 8, 9, 10, 100]) {
      // oxlint-disable-next-line no-await-in-loop -- one walk at a time
      const { pages, rowsRead } = await walkPages(read(byAge, 'a'), limit);
      expect(pages.flat().map((row) => row.id)).toEqual(whole);
      // Full pages, then the rest; the last page is never an empty one after a full list.
      expect(pages.slice(0, -1).every((page) => page.length === limit)).toBe(true);
      expect(pages).toHaveLength(Math.ceil(whole.length / limit));
      // The query never answers more than one row past the page.
      expect(Math.max(...rowsRead)).toBeLessThanOrEqual(limit + 1);
    }
  });

  it('reads a descending list the same way', async () => {
    const whole = await idsOf('created_at desc, id desc');
    const { pages } = await walkPages(read(newestFirst, 'a'), 2);
    expect(pages.flat().map((row) => row.id)).toEqual(whole);
    expect(whole[0]).toBe('r_01');
  });

  it('gives each row its place to the microsecond', async () => {
    const [first, second] = await read(byAge, 'a')({ limit: 1 });
    expect(first?.key).toEqual(['2026-10-05T10:00:00.000001Z', 'r_09']);
    expect(second?.key).toEqual(['2026-10-05T10:00:00.000002Z', 'r_07']);
  });

  it('starts with what followed an item removed between two pages', async () => {
    const first = pageSlice(await read(byAge, 'a')({ limit: 3 }), { limit: 3 });
    expect(first.items.map((row) => row.id)).toEqual(['r_09', 'r_07', 'r_08']);
    // The item the cursor names is removed, and so is one before it.
    await pool.query(`delete from keyset_probe where id in ('r_08', 'r_09')`);
    const next = await read(byAge, 'a')({ limit: 3, after: { key: first.next! } });
    expect(next.map((row) => row.item.id)).toEqual(['r_06', 'r_03', 'r_04', 'r_05']);
  });

  it('reads an item added later on a later page', async () => {
    const first = pageSlice(await read(byAge, 'a')({ limit: 8 }), { limit: 8 });
    await pool.query(
      `insert into keyset_probe values ('r_00', 'a', '2026-10-07T10:00:00Z', '2026-10-11')`,
    );
    const next = await read(byAge, 'a')({ limit: 8, after: { key: first.next! } });
    expect(next.map((row) => row.item.id)).toEqual(['r_01', 'r_00']);
  });

  it('resolves a cursor of the API 0.4.0: after the id it names, as its key would', async () => {
    const whole = await idsOf('created_at, id');
    for (const [rank, id] of whole.entries()) {
      // oxlint-disable-next-line no-await-in-loop -- one read at a time
      const rows = await read(byAge, 'a')({ limit: 2, after: { id, rank } });
      expect(rows.map((row) => row.item.id)).toEqual(whole.slice(rank + 1, rank + 4));
    }
    // The rank is only a fallback: a wrong one changes nothing while the item exists.
    const rows = await read(byAge, 'a')({ limit: 2, after: { id: 'r_06', rank: 0 } });
    expect(rows.map((row) => row.item.id)).toEqual(['r_03', 'r_04', 'r_05']);
  });

  it('falls back on the rank when the item of a 0.4.0 cursor is gone, as the API 0.4.0 did', async () => {
    // The third item was the last of a page of three: rank 2.
    await pool.query(`delete from keyset_probe where id = 'r_08'`);
    const rows = await read(byAge, 'a')({ limit: 3, after: { id: 'r_08', rank: 2 } });
    // What followed it now stands at its rank.
    expect(rows.map((row) => row.item.id)).toEqual(['r_06', 'r_03', 'r_04', 'r_05']);
    // Past the end: an empty last page, no error.
    await expect(read(byAge, 'a')({ limit: 3, after: { id: 'r_08', rank: 50 } })).resolves.toEqual(
      [],
    );
  });

  it('never leaves the scope of the list, whatever the cursor says', async () => {
    // A key from another list: only this list's rows after it.
    const others = await read(byAge, 'b')({ limit: 10 });
    const rows = await read(byAge, 'a')({ limit: 100, after: { key: others[0]!.key } });
    expect(rows.every((row) => row.item.scope === 'a')).toBe(true);
    // An id of another list is not in this one: its rank is used, within this list.
    const ranked = await read(byAge, 'a')({ limit: 2, after: { id: 's_01', rank: 7 } });
    expect(ranked.map((row) => row.item.id)).toEqual(['r_02', 'r_01']);
    expect((await walkPages(read(byAge, 'b'), 1)).pages.flat().map((row) => row.id)).toEqual([
      's_01',
      's_02',
    ]);
  });

  it('refuses a key that is not a place in the list, before any query', async () => {
    for (const key of [
      ['2026-10-05T10:00:00.000001Z'],
      ['2026-10-05T10:00:00.000001Z', 'r_09', 'more'],
      ['r_09', '2026-10-05T10:00:00.000001Z'],
      ['2026-10-05T10:00:00Z', 'r_09'],
      ['2026-02-30T10:00:00.000000Z', 'r_09'],
      ["2026-10-05T10:00:00.000001Z'::timestamptz); drop table keyset_probe; --", 'r_09'],
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- one read at a time
      await expect(read(byAge, 'a')({ limit: 2, after: { key } })).rejects.toBeInstanceOf(
        InvalidPageKeyError,
      );
    }
    // A text part is only ever a value.
    const rows = await read(
      byAge,
      'a',
    )({
      limit: 2,
      after: { key: ['2026-10-05T10:00:01.000000Z', "'; drop table keyset_probe; --"] },
    });
    expect(rows.map((row) => row.item.id)).toEqual(['r_02', 'r_01']);
  });

  it('orders and resumes on a day', async () => {
    const byDay = new Keyset([
      { column: probe.day, kind: 'day' },
      { column: probe.id, kind: 'text' },
    ]);
    const whole = await idsOf('day, id');
    const { pages } = await walkPages(read(byDay, 'a'), 2);
    expect(pages.flat().map((row) => row.id)).toEqual(whole);
    expect(pages[0]?.[1]?.day).toBe('2026-10-05');
    await expect(
      read(byDay, 'a')({ limit: 2, after: { key: ['2026-10-32', 'r_09'] } }),
    ).rejects.toBeInstanceOf(InvalidPageKeyError);
  });
});
