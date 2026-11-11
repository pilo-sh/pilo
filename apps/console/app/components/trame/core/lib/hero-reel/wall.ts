export type WallCell<T> = { tile: T; tone?: undefined } | { tile?: undefined; tone: 0 | 1 | 2 }

const NEAR = { 8: [1, 2, 5, 6, 0, 3, 4, 7], 12: [1, 2, 5, 6, 9, 10, 0, 3, 4, 7, 8, 11] }

export function wall<T>(tiles: T[]): WallCell<T>[] {
  const list = tiles.slice(0, 12)
  const n = list.length > 8 ? 12 : 8
  const out: WallCell<T>[] = Array.from({ length: n }, (_, i) => ({ tone: ((i + Math.floor(i / 4)) % 3) as 0 | 1 | 2 }))
  const taken = NEAR[n].slice(0, list.length).sort((a, b) => a - b)
  list.forEach((tile, k) => (out[taken[k]!] = { tile }))
  return out
}
