import { CURSOR_ENCODING, HTTP_ERROR_CODES, PAGE_LIMITS } from './http.constants.js';
import { HttpError } from './http-error.js';
import type { Page, PageQuery } from './http.types.js';

// Cursor pagination of the runtime API's lists (docs/API.md → Pagination): `limit` and `cursor`
// in, `items` and `pageInfo.nextCursor` out. A list keeps the order it always had; the cursor
// names the last item of a page, and the next page starts after it.

// A cursor is opaque to callers: the last item's id, and its rank as a fallback when that item
// no longer exists (removed between two pages).
function encodeCursor(id: string, rank: number): string {
  return Buffer.from(JSON.stringify([id, rank])).toString(CURSOR_ENCODING);
}

function invalidCursor(): HttpError {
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

function decodeCursor(cursor: string): { id: string; rank: number } {
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(cursor, CURSOR_ENCODING).toString('utf8'));
  } catch {
    throw invalidCursor();
  }
  if (!Array.isArray(decoded) || decoded.length !== 2) {
    throw invalidCursor();
  }
  const [id, rank] = decoded as unknown[];
  if (typeof id !== 'string' || typeof rank !== 'number' || !Number.isInteger(rank) || rank < 0) {
    throw invalidCursor();
  }
  return { id, rank };
}

// One page of a list already in its order. `idOf` gives what identifies an item in the list.
export function pageOf<T>(
  items: readonly T[],
  query: PageQuery,
  idOf: (item: T) => string,
): Page<T> {
  const limit = query.limit ?? PAGE_LIMITS.default;
  let start = 0;
  if (query.cursor !== undefined) {
    const { id, rank } = decodeCursor(query.cursor);
    const found = items.findIndex((item) => idOf(item) === id);
    // The item is gone: what followed it now stands at its rank.
    start = found === -1 ? Math.min(rank, items.length) : found + 1;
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
