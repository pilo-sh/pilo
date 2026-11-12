export const MAX = 3

export const slug = (label: string) =>
  label
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)

export function audienceKeys(labels: string[]): string[] {
  const seen = new Set<string>()
  return labels.map((label, i) => {
    let id = slug(label) || `audience-${i + 1}`
    if (seen.has(id)) id = `${id}-${i + 1}`
    seen.add(id)
    return id
  })
}

export function keyTarget(key: string, active: number, n: number, rtl = false): number | null {
  const step = rtl ? -1 : 1
  const keys: Record<string, number> = { ArrowRight: active + step, ArrowLeft: active - step, ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: n - 1 }
  return key in keys ? (keys[key]! + n) % n : null
}

export function fromHash(hash: string, keys: string[], ids: string[]): number {
  let id = hash.replace(/^#/, '')
  try { id = decodeURIComponent(id) } catch { /* a malformed address names no side */ }
  if (!id) return -1
  const i = keys.indexOf(id)
  return i >= 0 ? i : ids.indexOf(id)
}
