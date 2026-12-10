import { DAY_KEY_PATTERN, INSTANT_KEY_PATTERN, PAGE_FILL_ROUNDS } from './pagination.constants.js';
import type {
  InMemoryOrder,
  PageKey,
  PageRequest,
  PageSlice,
  PageSource,
  Positioned,
} from './pagination.types.js';

// One page of what the caller may see, from a source read `limit + 1` rows at a time. Rows the
// description leaves out do not shorten the page: the source is read again after the last row,
// a bounded number of times.
export async function fillPage<Row, View>(
  request: PageRequest,
  source: PageSource<Row, View>,
): Promise<PageSlice<View>> {
  const visible: Positioned<View>[] = [];
  let after = request.after;
  // Sequential by nature: each query starts after the last row of the previous one.
  // oxlint-disable no-await-in-loop
  for (let round = 1; ; round += 1) {
    const rows = await source.read({ limit: request.limit, after });
    const keys = new Map(rows.map((row) => [row.item, row.key]));
    for (const view of await source.describe(rows.map((row) => row.item))) {
      const row = source.rowOf(view);
      const key = row === undefined ? undefined : keys.get(row);
      if (key !== undefined) {
        visible.push({ item: view, key });
      }
    }
    if (visible.length > request.limit) {
      const page = visible.slice(0, request.limit);
      return { items: page.map((entry) => entry.item), next: page.at(-1)?.key ?? null };
    }
    const last = rows.at(-1);
    if (rows.length <= request.limit || last === undefined) {
      return { items: visible.map((entry) => entry.item), next: null };
    }
    if (round >= PAGE_FILL_ROUNDS) {
      // Every row read so far is behind the caller: the next page starts after the last one.
      return { items: visible.map((entry) => entry.item), next: last.key };
    }
    after = { key: last.key };
  }
  // oxlint-enable no-await-in-loop
}

// A page of rows nothing is left out of.
export function pageSlice<T>(rows: Positioned<T>[], request: PageRequest): PageSlice<T> {
  const page = rows.slice(0, request.limit);
  return {
    items: page.map((row) => row.item),
    next: rows.length > request.limit ? (page.at(-1)?.key ?? null) : null,
  };
}

// The instant as a page key carries it. A JavaScript date stops at the millisecond.
export function instantKey(instant: Date): string {
  return instant.toISOString().replace('Z', '000Z');
}

export function isInstantKey(value: string): boolean {
  if (!INSTANT_KEY_PATTERN.test(value)) {
    return false;
  }
  // A date that does not exist (February 30th) is refused here, not by the database.
  const time = Date.parse(`${value.slice(0, 23)}Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 23) === value.slice(0, 23);
}

export function isDayKey(value: string): boolean {
  if (!DAY_KEY_PATTERN.test(value)) {
    return false;
  }
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function compareKeys(left: PageKey, right: PageKey): number {
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const a = left[index] ?? '';
    const b = right[index] ?? '';
    if (a !== b) {
      return a < b ? -1 : 1;
    }
  }
  return 0;
}

// What a repository answers, for a list held in memory (test doubles): up to `limit + 1` items
// after the request's place, in the list's order.
export function inMemoryPage<T>(
  items: readonly T[],
  request: PageRequest,
  order: InMemoryOrder<T>,
): Positioned<T>[] {
  const direction = order.descending ? -1 : 1;
  const ordered = items
    .map((item) => ({ item, key: order.keyOf(item) }))
    .toSorted((left, right) => direction * compareKeys(left.key, right.key));
  const after = request.after;
  let start = 0;
  if (after !== undefined && 'key' in after) {
    const found = ordered.findIndex((entry) => direction * compareKeys(entry.key, after.key) > 0);
    start = found === -1 ? ordered.length : found;
  } else if (after !== undefined) {
    const found = ordered.findIndex((entry) => order.idOf(entry.item) === after.id);
    start = found === -1 ? Math.min(after.rank, ordered.length) : found + 1;
  }
  return ordered.slice(start, start + request.limit + 1);
}

// Every page of a list, read `limit` items at a time as a caller following the cursors would
// (tests): the pages, and how many rows each query answered.
export async function walkPages<T>(
  read: (request: PageRequest) => Promise<Positioned<T>[]>,
  limit: number,
): Promise<{ pages: T[][]; rowsRead: number[] }> {
  const pages: T[][] = [];
  const rowsRead: number[] = [];
  let request: PageRequest = { limit };
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- a page is asked with the previous one's cursor
    const rows = await read(request);
    rowsRead.push(rows.length);
    const slice = pageSlice(rows, request);
    pages.push(slice.items);
    if (slice.next === null) {
      return { pages, rowsRead };
    }
    request = { limit, after: { key: slice.next } };
  }
}
