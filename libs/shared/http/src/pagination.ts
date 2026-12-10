import {
  CURSOR_ENCODING,
  CURSOR_KEY_MAX_PARTS,
  HTTP_ERROR_CODES,
  PAGE_LIMITS,
} from './http.constants.js';
import { HttpError } from './http-error.js';
import type { PageKey, PagePosition, PageRequest, PageSlice } from '@pilo/pagination';
import type { Page, PageQuery } from './http.types.js';

// Cursor pagination of the runtime API's lists (docs/API.md → Pagination): `limit` and `cursor`
// in, `items` and `pageInfo.nextCursor` out. A list keeps the order it always had; the cursor
// names the last item of a page, and the next page starts after it.

// A cursor is opaque to callers. Two forms exist:
// - of a list paged in its query (#415): `{ k }`, the last item's key in the list's order (what
//   the list is ordered by, ending on the id). The next page is what follows that key, whether
//   the item still exists or not;
// - of a list paged in memory (`pageOf`), and of every list in the API 0.4.0: `[id, rank]`, the
//   last item's id, and its rank as a fallback when that item no longer exists.
// A list paged in its query accepts both, so a caller in the middle of a list across the upgrade
// goes on; a list paged in memory only ever gave, and accepts, the second.
function encodeCursor(id: string, rank: number): string {
  return Buffer.from(JSON.stringify([id, rank])).toString(CURSOR_ENCODING);
}

function encodeKey(key: PageKey): string {
  return Buffer.from(JSON.stringify({ k: key })).toString(CURSOR_ENCODING);
}

// What a cursor that is not one of the list answers; also for a key the list's query refuses.
export function invalidCursor(): HttpError {
  const message = 'Not a cursor of this list';
  return new HttpError(
    400,
    HTTP_ERROR_CODES.invalidRequest,
    `Invalid request: cursor: ${message}`,
    {
      details: { fields: [{ path: 'cursor', message }] },
    },
  );
}

function decodeCursor(cursor: string): PagePosition {
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(cursor, CURSOR_ENCODING).toString('utf8'));
  } catch {
    throw invalidCursor();
  }
  if (Array.isArray(decoded)) {
    return decodeRank(decoded);
  }
  const key =
    typeof decoded === 'object' && decoded !== null ? (decoded as { k?: unknown }).k : null;
  if (
    !Array.isArray(key) ||
    key.length === 0 ||
    key.length > CURSOR_KEY_MAX_PARTS ||
    !key.every((part): part is string => typeof part === 'string')
  ) {
    throw invalidCursor();
  }
  return { key };
}

function decodeRank(decoded: unknown[]): { id: string; rank: number } {
  if (decoded.length !== 2) {
    throw invalidCursor();
  }
  const [id, rank] = decoded;
  if (typeof id !== 'string' || typeof rank !== 'number' || !Number.isInteger(rank) || rank < 0) {
    throw invalidCursor();
  }
  return { id, rank };
}

// What a list paged in its query is asked: the caller's `limit` and `cursor` as plain values, for
// the use case to hand to its repository.
export function pageRequest(query: PageQuery): PageRequest {
  return {
    limit: query.limit ?? PAGE_LIMITS.default,
    ...(query.cursor === undefined ? {} : { after: decodeCursor(query.cursor) }),
  };
}

// The answer of a list paged in its query.
export function pageResponse<T, R>(slice: PageSlice<T>, toResponse: (item: T) => R): Page<R> {
  return {
    items: slice.items.map((item) => toResponse(item)),
    pageInfo: { nextCursor: slice.next === null ? null : encodeKey(slice.next) },
  };
}

// One page of a list already in its order, for the lists that are small by nature (the sign-in
// providers, an organization's roles, the catalog): the whole list is read, then cut. `idOf`
// gives what identifies an item in the list.
export function pageOf<T>(
  items: readonly T[],
  query: PageQuery,
  idOf: (item: T) => string,
): Page<T> {
  const limit = query.limit ?? PAGE_LIMITS.default;
  let start = 0;
  if (query.cursor !== undefined) {
    const position = decodeCursor(query.cursor);
    if ('key' in position) {
      // These lists never gave a key.
      throw invalidCursor();
    }
    const found = items.findIndex((item) => idOf(item) === position.id);
    // The item is gone: what followed it now stands at its rank.
    start = found === -1 ? Math.min(position.rank, items.length) : found + 1;
  }
  const page = items.slice(start, start + limit);
  const last = page.at(-1);
  const more = start + page.length < items.length;
  return {
    items: page,
    pageInfo: {
      nextCursor:
        more && last !== undefined ? encodeCursor(idOf(last), start + page.length - 1) : null,
    },
  };
}
