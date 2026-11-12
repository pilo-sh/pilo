export const MAX = 9

export type Place = { c: number; r: number; big?: true }
const B = (c: number, r: number): Place => ({ c, r, big: true })
const S = (c: number, r: number): Place => ({ c, r })

const LAYOUTS: Record<number, { cols: 3 | 4; places: Place[] }> = {
  1: { cols: 4, places: [B(2, 1)] },
  2: { cols: 4, places: [B(1, 1), B(3, 1)] },
  3: { cols: 3, places: [B(1, 1), S(3, 1), S(3, 2)] },
  4: { cols: 4, places: [S(1, 1), S(2, 1), S(3, 1), S(4, 1)] },
  5: { cols: 4, places: [B(2, 1), S(1, 1), S(4, 1), S(1, 2), S(4, 2)] },
  6: { cols: 4, places: [B(1, 1), S(3, 1), S(4, 1), B(3, 2), S(1, 3), S(2, 3)] },
  7: { cols: 4, places: [B(1, 1), S(3, 1), S(4, 1), B(3, 2), B(1, 3), S(3, 4), S(4, 4)] },
  8: { cols: 4, places: [S(1, 1), S(2, 1), S(3, 1), S(4, 1), S(1, 2), S(2, 2), S(3, 2), S(4, 2)] },
  9: { cols: 4, places: [B(2, 1), S(1, 1), S(4, 1), S(1, 2), S(4, 2), S(1, 3), S(2, 3), S(3, 3), S(4, 3)] },
}

export function mosaic(count: number) {
  return LAYOUTS[Math.max(1, Math.min(count, MAX))]!
}
