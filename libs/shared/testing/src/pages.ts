import { pageSlice, walkPages } from '@pilo/pagination';
import { expect } from 'vitest';
import type { PagedList } from './testing.types.js';

// What every list read page by page in its query must hold (docs/API.md → Pagination, #415),
// checked against the whole list read by other means:
// - the pages are complete and in the order of the list, no item skipped or repeated, whatever
//   the page size, ties on the ordering key included;
// - no next page is announced after the last one, and no query answers more than one row past
//   its page (a list that went back to reading everything fails here);
// - a cursor of the API 0.4.0 (an id and a rank) still resumes after the item it names, and from
//   its rank when that item is gone;
// - when the item a cursor names is removed between two pages, the next page starts with what
//   followed it.
export async function expectListReadByPage<T>(list: PagedList<T>): Promise<void> {
  const whole = list.expected;
  expect(whole.length).toBeGreaterThanOrEqual(4);
  const ids = (items: T[]) => items.map((item) => list.idOf(item));

  for (const limit of new Set([1, 2, 3, whole.length - 1, whole.length, whole.length + 1])) {
    // oxlint-disable-next-line no-await-in-loop -- one walk at a time
    const { pages, rowsRead } = await walkPages(list.read, limit);
    expect(ids(pages.flat())).toEqual(whole);
    expect(pages).toHaveLength(Math.ceil(whole.length / limit));
    expect(pages.slice(0, -1).every((page) => page.length === limit)).toBe(true);
    expect(Math.max(...rowsRead)).toBeLessThanOrEqual(limit + 1);
  }

  for (const [rank, id] of whole.entries()) {
    // oxlint-disable-next-line no-await-in-loop -- one read at a time
    const named = await list.read({ limit: 2, after: { id, rank } });
    expect(ids(named.map((row) => row.item))).toEqual(whole.slice(rank + 1, rank + 4));
    // oxlint-disable-next-line no-await-in-loop -- one read at a time
    const gone = await list.read({ limit: 2, after: { id: `${id}_gone`, rank } });
    expect(ids(gone.map((row) => row.item))).toEqual(whole.slice(rank, rank + 3));
  }

  const request = { limit: 2 };
  const first = pageSlice(await list.read(request), request);
  expect(ids(first.items)).toEqual(whole.slice(0, 2));
  expect(first.next).not.toBeNull();
  await list.remove(whole[1] as string);
  const next = await list.read({ limit: 2, after: { key: first.next ?? [] } });
  expect(ids(next.map((row) => row.item))).toEqual(whole.slice(2, 5));
  // The same from a cursor of the API 0.4.0, whose item is gone too: its rank.
  const ranked = await list.read({ limit: 2, after: { id: whole[1] as string, rank: 1 } });
  expect(ids(ranked.map((row) => row.item))).toEqual(whole.slice(2, 5));
}
