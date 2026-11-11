export type BentoSize = 'large' | 'wide' | 'small'
export interface BentoCell<T> {
  tile: T
  index: number
  size: BentoSize
}
export interface BentoPack<T> {
  cells: BentoCell<T>[]
  rows: number
}

function fills(widths: number[], caps: (row: number) => number): number | null {
  let row = 0
  let left = caps(0)
  for (const w of widths) {
    if (w > left) return null
    left -= w
    if (left === 0) left = caps(++row)
  }
  return left === caps(row) ? row : null
}
const paired = (widths: number[]) => widths.join('').split('2').every((run) => run.length % 2 === 0)

export function packBento<T extends { size?: string }>(tiles: T[], layout: 'grid' | 'spotlight'): BentoPack<T> {
  const lead = Math.max(0, tiles.findIndex((t) => t.size === 'large'))
  const rest = tiles.map((tile, index) => ({ tile, index })).filter((t) => t.index !== lead)
  const wish = rest.map((t) => (t.tile.size === 'wide' || t.tile.size === 'large' ? 2 : 1))
  let best: { widths: number[]; rows: number; score: number } | null = null
  for (let mask = 0; mask < 1 << rest.length; mask++) {
    const widths = rest.map((_, i) => (mask & (1 << i) ? 2 : 1))
    if (!paired(widths)) continue
    const rows = layout === 'grid' ? fills(widths, (r) => (r < 2 ? 2 : 4)) : fills(widths, () => 2)
    if (rows === null || (layout === 'grid' ? rows < 2 : rows < 2 || rows > 3)) continue
    const missed = widths.filter((w, i) => w !== wish[i]).length
    const score = missed * 100 + widths.filter((w) => w === 2).length
    if (!best || score < best.score) best = { widths, rows, score }
  }
  const widths = best?.widths ?? wish.map(() => 1)
  const cells: BentoCell<T>[] = [
    { tile: tiles[lead]!, index: lead, size: 'large' },
    ...rest.map((t, i) => ({ ...t, size: (widths[i] === 2 ? 'wide' : 'small') as BentoSize })),
  ]
  return { cells, rows: best?.rows ?? Math.ceil(rest.length / 2) }
}

export interface PairCell<T> {
  tile: T
  index: number
  size: 'wide' | 'small' | 'full'
}
export function pairBento<T extends { size?: string }>(tiles: T[]): PairCell<T>[] {
  const asks = (t?: T) => t?.size === 'wide' || t?.size === 'large'
  const cells: PairCell<T>[] = []
  for (let i = 0, row = 0; i < tiles.length; i += 2, row++) {
    const a = tiles[i]!
    const b = tiles[i + 1]
    if (!b) {
      cells.push({ tile: a, index: i, size: 'full' })
      break
    }
    const firstWide = asks(a) !== asks(b) ? asks(a) : row % 2 === 1
    cells.push({ tile: a, index: i, size: firstWide ? 'wide' : 'small' }, { tile: b, index: i + 1, size: firstWide ? 'small' : 'wide' })
  }
  return cells
}
