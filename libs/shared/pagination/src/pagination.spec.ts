import { describe, expect, it } from 'vitest';
import { PAGE_FILL_ROUNDS } from './pagination.constants.js';
import {
  fillPage,
  inMemoryPage,
  instantKey,
  isDayKey,
  isInstantKey,
  pageSlice,
  walkPages,
} from './pagination.js';
import type { PageRequest, Positioned } from './pagination.types.js';

interface Row {
  id: string;
  at: Date;
  hidden?: boolean;
}

const order = {
  keyOf: (row: Row) => [instantKey(row.at), row.id],
  idOf: (row: Row) => row.id,
};

// `count` rows, two per instant: every key but the id is shared by two neighbours.
function rows(count: number, hidden: (index: number) => boolean = () => false): Row[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `row_${String(index).padStart(4, '0')}`,
    at: new Date(Date.UTC(2026, 0, 1, 0, 0, Math.floor(index / 2))),
    hidden: hidden(index),
  }));
}

// A source over rows held in memory, which records what each query was asked.
function sourceOf(all: Row[]) {
  const requests: PageRequest[] = [];
  return {
    requests,
    source: {
      read: async (request: PageRequest): Promise<Positioned<Row>[]> => {
        requests.push(request);
        return inMemoryPage(all, request, order);
      },
      describe: (read: Row[]) => read.filter((row) => !row.hidden),
      rowOf: (row: Row) => row,
    },
  };
}

describe('a page key', () => {
  it('writes an instant to the microsecond, and tells one from anything else', () => {
    expect(instantKey(new Date('2026-10-05T10:00:00.123Z'))).toBe('2026-10-05T10:00:00.123000Z');
    expect(isInstantKey('2026-10-05T10:00:00.123456Z')).toBe(true);
    for (const value of [
      '2026-10-05T10:00:00.123Z',
      '2026-10-05 10:00:00.123456Z',
      '2026-02-30T10:00:00.000000Z',
      '2026-13-01T10:00:00.000000Z',
      "2026-10-05T10:00:00.000000Z'; drop table x; --",
      '',
    ]) {
      expect(isInstantKey(value)).toBe(false);
    }
  });

  it('tells a day from anything else', () => {
    expect(isDayKey('2026-10-05')).toBe(true);
    for (const value of ['2026-02-30', '2026-1-5', 'yesterday', '2026-10-05T00:00:00Z', '']) {
      expect(isDayKey(value)).toBe(false);
    }
  });
});

describe('pageSlice', () => {
  it('keeps `limit` rows and gives the key of the last one while more exist', () => {
    const read = inMemoryPage(rows(5), { limit: 2 }, order);
    expect(read).toHaveLength(3);
    const slice = pageSlice(read, { limit: 2 });
    expect(slice.items.map((row) => row.id)).toEqual(['row_0000', 'row_0001']);
    expect(slice.next).toEqual(['2026-01-01T00:00:00.000000Z', 'row_0001']);
  });

  it('answers null on the last page, full or not', () => {
    expect(pageSlice(inMemoryPage(rows(2), { limit: 2 }, order), { limit: 2 }).next).toBeNull();
    expect(pageSlice(inMemoryPage(rows(1), { limit: 2 }, order), { limit: 2 }).next).toBeNull();
    expect(pageSlice(inMemoryPage([], { limit: 2 }, order), { limit: 2 })).toEqual({
      items: [],
      next: null,
    });
  });
});

describe('inMemoryPage', () => {
  it('starts after a key, ties on the instant included', async () => {
    const all = rows(7);
    const { pages, rowsRead } = await walkPages(
      async (request) => inMemoryPage(all, request, order),
      3,
    );
    expect(pages.map((page) => page.map((row) => row.id))).toEqual([
      ['row_0000', 'row_0001', 'row_0002'],
      ['row_0003', 'row_0004', 'row_0005'],
      ['row_0006'],
    ]);
    // Never more than one row past the page.
    expect(rowsRead).toEqual([4, 4, 1]);
  });

  it('reads a descending list from its end', () => {
    const page = inMemoryPage(rows(5), { limit: 2 }, { ...order, descending: true });
    expect(page.map((row) => row.item.id)).toEqual(['row_0004', 'row_0003', 'row_0002']);
    const next = inMemoryPage(
      rows(5),
      { limit: 2, after: { key: page[1]!.key } },
      { ...order, descending: true },
    );
    expect(next.map((row) => row.item.id)).toEqual(['row_0002', 'row_0001', 'row_0000']);
  });

  it('resolves a place given as an id and a rank: after the id, or from the rank without it', () => {
    const all = rows(6);
    const after = (id: string, rank: number) =>
      inMemoryPage(all, { limit: 2, after: { id, rank } }, order).map((row) => row.item.id);
    expect(after('row_0001', 1)).toEqual(['row_0002', 'row_0003', 'row_0004']);
    // The rank is wrong: the id wins.
    expect(after('row_0001', 4)).toEqual(['row_0002', 'row_0003', 'row_0004']);
    // The item is gone: what followed it stands at its rank.
    expect(after('row_gone', 3)).toEqual(['row_0003', 'row_0004', 'row_0005']);
    expect(after('row_gone', 60)).toEqual([]);
  });
});

describe('fillPage', () => {
  it('answers a page in one query when nothing is left out', async () => {
    const { source, requests } = sourceOf(rows(5));
    const page = await fillPage({ limit: 2 }, source);
    expect(page.items.map((row) => row.id)).toEqual(['row_0000', 'row_0001']);
    expect(page.next).toEqual(['2026-01-01T00:00:00.000000Z', 'row_0001']);
    expect(requests).toEqual([{ limit: 2, after: undefined }]);
  });

  it('reads on until the page is full when rows are left out, and loses none', async () => {
    // Two rows out of three are hidden.
    const all = rows(30, (index) => index % 3 !== 0);
    const { source } = sourceOf(all);
    const seen: string[] = [];
    let request: PageRequest = { limit: 4 };
    const sizes: number[] = [];
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- a page is asked with the previous one's cursor
      const page = await fillPage(request, source);
      seen.push(...page.items.map((row) => row.id));
      sizes.push(page.items.length);
      if (page.next === null) {
        break;
      }
      request = { limit: 4, after: { key: page.next } };
    }
    expect(seen).toEqual(all.filter((row) => !row.hidden).map((row) => row.id));
    // Full pages, then what is left.
    expect(sizes).toEqual([4, 4, 2]);
  });

  it('gives the cursor of the last visible item of the page, not of the last row read', async () => {
    const all = rows(10, (index) => index === 2);
    const { source } = sourceOf(all);
    const page = await fillPage({ limit: 2 }, source);
    expect(page.items.map((row) => row.id)).toEqual(['row_0000', 'row_0001']);
    const next = await fillPage({ limit: 2, after: { key: page.next! } }, source);
    expect(next.items.map((row) => row.id)).toEqual(['row_0003', 'row_0004']);
  });

  it('answers null when the list ends on rows left out', async () => {
    const { source } = sourceOf(rows(6, (index) => index >= 2));
    const page = await fillPage({ limit: 2 }, source);
    expect(page).toEqual({
      items: [
        expect.objectContaining({ id: 'row_0000' }),
        expect.objectContaining({ id: 'row_0001' }),
      ],
      next: null,
    });
  });

  it('stops after a bounded number of queries, with a cursor to carry on from', async () => {
    // Nothing visible before the very end of a long list.
    const all = rows(100, (index) => index < 99);
    const { source, requests } = sourceOf(all);
    const first = await fillPage({ limit: 2 }, source);
    expect(requests).toHaveLength(PAGE_FILL_ROUNDS);
    expect(first.items).toEqual([]);
    // Each query read three rows: the cursor stands after the last of them.
    expect(first.next).toEqual(order.keyOf(all[PAGE_FILL_ROUNDS * 3 - 1]!));
    // A caller that follows the cursors reaches the end, and the one visible item.
    const seen: string[] = [];
    let next = first.next;
    while (next !== null) {
      // oxlint-disable-next-line no-await-in-loop -- a page is asked with the previous one's cursor
      const page = await fillPage({ limit: 2, after: { key: next } }, source);
      seen.push(...page.items.map((row) => row.id));
      next = page.next;
    }
    expect(seen).toEqual(['row_0099']);
  });

  it('hands a place given as an id and a rank to the first query only', async () => {
    const { source, requests } = sourceOf(rows(12, (index) => index % 2 === 1));
    const page = await fillPage({ limit: 3, after: { id: 'row_0002', rank: 1 } }, source);
    expect(page.items.map((row) => row.id)).toEqual(['row_0004', 'row_0006', 'row_0008']);
    expect(requests[0]).toEqual({ limit: 3, after: { id: 'row_0002', rank: 1 } });
    expect(requests.slice(1).every((request) => request.after && 'key' in request.after)).toBe(
      true,
    );
  });
});
