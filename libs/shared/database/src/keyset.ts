import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import {
  InvalidPageKeyError,
  isDayKey,
  isInstantKey,
  type PageKey,
  type PageRequest,
  type Positioned,
} from '@pilo/pagination';
import type {
  DatabaseExecutor,
  KeysetColumn,
  KeysetDirection,
  KeysetSource,
} from './database.types.js';

// The order of a list read page by page in the query (docs/API.md → Pagination): its columns,
// ending on the one that makes a place unique, all ascending or all descending. A page is the
// `limit + 1` rows after a key, which an index on the same columns answers without reading what
// comes before.
export class Keyset {
  constructor(
    private readonly columns: readonly KeysetColumn[],
    private readonly direction: KeysetDirection = 'asc',
  ) {}

  get orderBy(): SQL[] {
    return this.columns.map(({ column }) =>
      this.direction === 'asc' ? asc(column) : desc(column),
    );
  }

  // A row's place, selected with it: a JSON array of text, an instant to the microsecond (a
  // JavaScript date would lose them, and two rows of the same millisecond with them).
  get position(): SQL<string> {
    const parts = this.columns.map(({ column, kind }) => {
      if (kind === 'instant') {
        return sql`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
      }
      return sql`${column}::text`;
    });
    return sql<string>`json_build_array(${sql.join(parts, sql`, `)})::text`;
  }

  // The rows strictly after a place.
  after(key: PageKey): SQL {
    if (key.length !== this.columns.length) {
      throw new InvalidPageKeyError();
    }
    const values = this.columns.map(({ kind }, index) => {
      const value = key[index] as string;
      if (kind === 'instant') {
        if (!isInstantKey(value)) {
          throw new InvalidPageKeyError();
        }
        return sql`${value}::timestamptz`;
      }
      if (kind === 'day') {
        if (!isDayKey(value)) {
          throw new InvalidPageKeyError();
        }
        return sql`${value}::date`;
      }
      return sql`${value}::text`;
    });
    const row = sql.join(
      this.columns.map(({ column }) => sql`${column}`),
      sql`, `,
    );
    const comparison = this.direction === 'asc' ? sql`>` : sql`<`;
    return sql`(${row}) ${comparison} (${sql.join(values, sql`, `)})`;
  }

  // Up to `limit + 1` rows after the request's place. A place given as an id and a rank (a
  // cursor of the API 0.4.0) is resolved here: after the key of that id when the list still
  // holds it, and from its rank when it does not.
  async read<Row extends { position: string }>(
    request: PageRequest,
    source: KeysetSource<Row>,
  ): Promise<Positioned<Row>[]> {
    let after: SQL | undefined;
    let offset = 0;
    if (request.after !== undefined && 'key' in request.after) {
      after = this.after(request.after.key);
    } else if (request.after !== undefined) {
      const position = await source.locate(request.after.id);
      if (position === undefined) {
        offset = request.after.rank;
      } else {
        after = this.after(parsePosition(position));
      }
    }
    const rows = await source.rows({ after, limit: request.limit + 1, offset });
    return rows.map((row) => ({ item: row, key: parsePosition(row.position) }));
  }

  // The same for the rows of one table within a scope (an organization's, a project's…): `id` is
  // the column a cursor of the API 0.4.0 named a row by.
  async readTable<Table extends PgTable>(
    executor: DatabaseExecutor,
    request: PageRequest,
    list: { table: Table; id: PgColumn; scope: SQL | undefined },
  ): Promise<Positioned<Table['$inferSelect']>[]> {
    const table: PgTable = list.table;
    const rows = await this.read(request, {
      locate: async (id) => {
        const [found] = await executor
          .select({ position: this.position })
          .from(table)
          .where(and(list.scope, eq(list.id, id)));
        return found?.position;
      },
      rows: ({ after, limit, offset }) =>
        executor
          .select({ row: table, position: this.position })
          .from(table)
          .where(and(list.scope, after))
          .orderBy(...this.orderBy)
          .limit(limit)
          .offset(offset),
    });
    return rows.map(({ item, key }) => ({ item: item.row as Table['$inferSelect'], key }));
  }
}

function parsePosition(position: string): PageKey {
  return JSON.parse(position) as string[];
}
