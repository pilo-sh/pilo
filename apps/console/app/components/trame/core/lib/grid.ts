export const gridColumns = (count: number, want: 2 | 3 | 4 = 4): number => {
  if (count <= 4 || want === 2) return Math.max(Math.min(count, want), 1)
  const order = want === 3 ? [3, 4] : [4, 3]
  return order.find((c) => count % c !== 1) ?? want
}
export const LG_COLS: Record<number, string> = { 1: 'lg:grid-cols-1', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' }
