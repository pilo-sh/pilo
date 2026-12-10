// One page of a list read in its own order, as plain values: what a use case receives from its
// caller and hands to its repository, and what comes back (docs/API.md → Pagination). Nothing
// here knows HTTP or SQL.

// Where an item stands in its list: the values the list is ordered by, in that order, ending on
// what makes the place unique (the id). Text only: an instant is written with its microseconds.
export type PageKey = readonly string[];

// The place a page starts after, as the previous page gave it.
export interface KeyPosition {
  key: PageKey;
}

// The place as a cursor of the API 0.4.0 gave it: the last item's id, and its rank for when that
// item no longer exists. Still accepted so that a caller in the middle of a list is not refused.
export interface RankPosition {
  id: string;
  rank: number;
}

export type PagePosition = KeyPosition | RankPosition;

export interface PageRequest {
  // Items wanted at most. A repository reads one more to know whether a next page exists.
  limit: number;
  // Absent for the first page.
  after?: PagePosition;
}

// An item with its place in the list it was read from.
export interface Positioned<T> {
  item: T;
  key: PageKey;
}

export interface PageSlice<T> {
  items: T[];
  // Where the next page starts after; null on the last page.
  next: PageKey | null;
}

// How a use case fills a page whose items it describes, and may leave out, after the query.
export interface PageSource<Row, View> {
  // Up to `limit + 1` rows after the request's place, in the list's order.
  read(request: PageRequest): Promise<Positioned<Row>[]>;
  // The rows as the caller sees them, in the same order, without the ones it may not see.
  describe(rows: Row[]): Promise<View[]> | View[];
  // The row a view was made from: it gives the view its place.
  rowOf(view: View): Row | undefined;
}

// How a list held in memory is ordered (test doubles of the repositories).
export interface InMemoryOrder<T> {
  keyOf(item: T): PageKey;
  // What a cursor of the API 0.4.0 named the item by.
  idOf(item: T): string;
  descending?: boolean;
}
