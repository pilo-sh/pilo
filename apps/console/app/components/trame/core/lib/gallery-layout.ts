export function balanced<T>(all: T[], max: number): T[][] {
  const count = Math.ceil(all.length / max) || 1
  const base = Math.floor(all.length / count)
  const extra = all.length % count
  let at = 0
  return Array.from({ length: count }, (_, r) => {
    const size = base + (r < extra ? 1 : 0)
    const row = all.slice(at, at + size)
    at += size
    return row
  }).filter((r) => r.length)
}

export const pad = (k: number) => String(k).padStart(2, '0')
