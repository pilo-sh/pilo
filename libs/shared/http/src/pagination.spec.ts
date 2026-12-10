import { describe, expect, it } from 'vitest';
import { PAGE_LIMITS } from './http.constants.js';
import { HttpError } from './http-error.js';
import { pageQuerySchema } from './http.schemas.js';
import { pageOf, pageRequest, pageResponse } from './pagination.js';

const items = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `item_${String(index).padStart(3, '0')}` }));
const idOf = (item: { id: string }) => item.id;
const ids = (page: { items: { id: string }[] }) => page.items.map(idOf);

// Every page of a list, following the cursors.
function walk(list: { id: string }[], limit: number): string[][] {
  const pages: string[][] = [];
  let cursor: string | undefined;
  do {
    const page = pageOf(list, { limit, cursor }, idOf);
    pages.push(ids(page));
    cursor = page.pageInfo.nextCursor ?? undefined;
  } while (cursor !== undefined);
  return pages;
}

describe('pages of a runtime list', () => {
  it('answers the first hundred items to a caller that asks nothing, with a cursor', () => {
    const page = pageOf(items(250), {}, idOf);
    expect(page.items).toHaveLength(PAGE_LIMITS.default);
    expect(page.items[0]).toEqual({ id: 'item_000' });
    expect(page.pageInfo.nextCursor).toEqual(expect.any(String));
  });

  it('answers a short list whole, without a cursor', () => {
    expect(pageOf(items(3), {}, idOf)).toEqual({
      items: items(3),
      pageInfo: { nextCursor: null },
    });
    expect(pageOf([], {}, idOf)).toEqual({ items: [], pageInfo: { nextCursor: null } });
    // Exactly one page: no cursor leading to an empty page.
    expect(pageOf(items(100), {}, idOf).pageInfo.nextCursor).toBeNull();
  });

  it('keeps the order of the list and returns each item once across the pages', () => {
    const list = items(7);
    const pages = walk(list, 3);
    expect(pages.map((page) => page.length)).toEqual([3, 3, 1]);
    expect(pages.flat()).toEqual(list.map(idOf));
  });

  it('gives a cursor that is opaque and resumes after the last item of the page', () => {
    const list = items(5);
    const first = pageOf(list, { limit: 2 }, idOf);
    const cursor = first.pageInfo.nextCursor ?? '';
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(cursor).not.toContain('item_001');
    expect(ids(pageOf(list, { limit: 2, cursor }, idOf))).toEqual(['item_002', 'item_003']);
    // The same cursor reads the same page again, with another page size too.
    expect(ids(pageOf(list, { limit: 1, cursor }, idOf))).toEqual(['item_002']);
  });

  it('follows the list when items were added or removed between two pages', () => {
    const list = items(6);
    const cursor = pageOf(list, { limit: 2 }, idOf).pageInfo.nextCursor ?? '';
    // An item appended since: it comes on a later page.
    expect(ids(pageOf([...list, { id: 'item_new' }], { limit: 10, cursor }, idOf))).toEqual([
      'item_002',
      'item_003',
      'item_004',
      'item_005',
      'item_new',
    ]);
    // The cursor's own item removed since: the page starts with what followed it.
    const without = list.filter((item) => item.id !== 'item_001');
    expect(ids(pageOf(without, { limit: 2, cursor }, idOf))).toEqual(['item_002', 'item_003']);
    // Everything after it removed: an empty last page, never an error.
    expect(pageOf(list.slice(0, 1), { limit: 2, cursor }, idOf)).toEqual({
      items: [],
      pageInfo: { nextCursor: null },
    });
  });

  it('refuses what is not a cursor with the validation error of the API', () => {
    for (const cursor of ['nope', Buffer.from('{"a":1}').toString('base64url'), '']) {
      let thrown: unknown;
      try {
        pageOf(items(3), { cursor }, idOf);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(HttpError);
      expect((thrown as HttpError).getStatus()).toBe(400);
      expect((thrown as HttpError).code).toBe('INVALID_REQUEST');
      expect((thrown as HttpError).details).toEqual({
        fields: [{ path: 'cursor', message: 'Not a cursor of this list' }],
      });
    }
  });

  it('bounds the page size: 1 to 100, an integer', () => {
    expect(pageQuerySchema.parse({})).toEqual({});
    expect(pageQuerySchema.parse({ limit: '1' })).toEqual({ limit: 1 });
    expect(pageQuerySchema.parse({ limit: '100', cursor: 'abc' })).toEqual({
      limit: 100,
      cursor: 'abc',
    });
    for (const limit of ['0', '101', '-1', '1.5', 'ten']) {
      expect(pageQuerySchema.safeParse({ limit }).success).toBe(false);
    }
    expect(pageQuerySchema.safeParse({ cursor: 'x'.repeat(513) }).success).toBe(false);
    // What these lists never read is ignored, as before they were paginated.
    expect(pageQuerySchema.parse({ other: 'value' })).toEqual({});
  });
});

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const KEY = ['2026-10-05T10:00:00.123456Z', 'mem_01'];

describe('pages of a list read in its query', () => {
  it('hands the use case plain values: the limit, a hundred by default, and no place', () => {
    expect(pageRequest({})).toEqual({ limit: PAGE_LIMITS.default });
    expect(pageRequest({ limit: 7 })).toEqual({ limit: 7 });
  });

  it('answers the key of the last item as an opaque cursor, and reads it back', () => {
    const page = pageResponse({ items: [{ n: 1 }, { n: 2 }], next: KEY }, (item) => item.n * 10);
    expect(page.items).toEqual([10, 20]);
    const cursor = page.pageInfo.nextCursor;
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(pageRequest({ limit: 2, cursor: cursor! })).toEqual({ limit: 2, after: { key: KEY } });
  });

  it('answers no cursor on the last page', () => {
    expect(pageResponse({ items: [1], next: null }, (item) => item)).toEqual({
      items: [1],
      pageInfo: { nextCursor: null },
    });
  });

  it('still reads a cursor of the API 0.4.0: the id of the last item and its rank', () => {
    // Exactly what `pageOf` gave, and gives.
    const old = pageOf(items(5), { limit: 2 }, idOf).pageInfo.nextCursor!;
    expect(pageRequest({ cursor: old })).toEqual({
      limit: PAGE_LIMITS.default,
      after: { id: 'item_001', rank: 1 },
    });
    expect(pageRequest({ cursor: encode(['mem_01', 41]) })).toEqual({
      limit: PAGE_LIMITS.default,
      after: { id: 'mem_01', rank: 41 },
    });
  });

  it('refuses what is neither form with the validation error of the API', () => {
    for (const cursor of [
      'not-base64-json',
      encode({}),
      encode({ k: [] }),
      encode({ k: 'mem_01' }),
      encode({ k: ['a', 2] }),
      encode({ k: [null] }),
      encode({ k: Array.from({ length: 9 }, () => 'a') }),
      encode(['mem_01']),
      encode(['mem_01', -1]),
      encode(['mem_01', 1.5]),
      encode('mem_01'),
      encode(null),
      encode(3),
    ]) {
      let thrown: unknown;
      try {
        pageRequest({ cursor });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(HttpError);
      expect((thrown as HttpError).getStatus()).toBe(400);
      expect((thrown as HttpError).details).toEqual({
        fields: [{ path: 'cursor', message: 'Not a cursor of this list' }],
      });
    }
  });

  it('never takes a key for a place in a list paged in memory', () => {
    expect(() => pageOf(items(5), { cursor: encode({ k: KEY }) }, idOf)).toThrow(HttpError);
  });
});
