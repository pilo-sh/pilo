export type Column = { key: string }
export type CellValue = boolean | string | undefined

export const kind = (v: CellValue) => (v === true ? 'yes' : v === undefined || v === false || v === '' ? 'no' : 'text')
export const value = (row: { values: Record<string, boolean | string> }, c: Column): CellValue => row.values[c.key]
export const included = <R extends { values: Record<string, boolean | string> }>(groups: { title: string; rows: R[] }[], c: Column) =>
  groups
    .map((g) => ({ title: g.title, rows: g.rows.filter((r) => kind(value(r, c)) !== 'no') }))
    .filter((g) => g.rows.length)
export const gridCols = (n: number) => (n === 2 ? 'md:grid-cols-2 max-w-4xl mx-auto' : n === 3 ? 'lg:grid-cols-3' : 'md:grid-cols-2 xl:grid-cols-4')
