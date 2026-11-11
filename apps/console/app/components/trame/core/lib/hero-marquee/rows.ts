export const TWO_ROWS = 6
export const LOOP_MIN = 3
export const ROW_MIN = 8

export interface Tile<T> { image: T; repeat: boolean }
export interface Row<T> { tiles: Tile<T>[]; loops: boolean; seconds: number; reverse: boolean }

export function rows<T>(images: T[]): Row<T>[] {
  const groups = images.length < TWO_ROWS ? [images] : [images.filter((_, i) => i % 2 === 0), images.filter((_, i) => i % 2 === 1)]
  return groups.map((group, r) => {
    const loops = group.length >= LOOP_MIN
    const passes = loops ? Math.ceil(ROW_MIN / group.length) : 1
    const tiles = Array.from({ length: passes }, (_, p) => group.map((image) => ({ image, repeat: p > 0 }))).flat()
    return { tiles, loops, seconds: tiles.length * 6, reverse: r === 1 }
  })
}

export const THREE_COLS = 9
export const COL_MIN = 6

export interface Column<T> { tiles: Tile<T>[]; seconds: number; reverse: boolean }

export function columns<T>(images: T[]): Column<T>[] {
  const k = images.length >= THREE_COLS ? 3 : 2
  const spread = images.length >= 2 * k
  return Array.from({ length: k }, (_, c) => {
    const group = spread ? images.filter((_, i) => i % k === c) : [...images.slice(c), ...images.slice(0, c)]
    const passes = Math.ceil(COL_MIN / group.length)
    const tiles = Array.from({ length: passes }, (_, p) => group.map((image) => ({ image, repeat: p > 0 || (!spread && c > 0) }))).flat()
    return { tiles, seconds: tiles.length * 7, reverse: c % 2 === 1 }
  })
}
