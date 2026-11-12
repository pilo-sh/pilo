type Range = [number, number]
export type RecordSearchHit = {
  [key: string]: unknown
  id: string | number
  type: string
  title: string
  code?: string
  snippet?: string
  place?: string[]
  meta?: string
  marks?: { title?: Range[]; snippet?: Range[] }
}
export type RecordSearchType = {
  key: string
  label: string
  count: number
  icon?: 'project' | 'task' | 'document' | 'person' | 'company' | 'deal' | 'contact' | 'message' | 'file' | 'event' | 'ticket' | 'invoice' | 'folder' | 'page'
}

export type Segment = { text: string; mark: boolean }

export function segments(text: string, ranges?: readonly (readonly [number, number])[] | null): Segment[] {
  const clean = (ranges ?? [])
    .filter((r) => Array.isArray(r) && Number.isInteger(r[0]) && Number.isInteger(r[1]))
    .map(([s, e]) => [Math.max(0, Math.min(s, text.length)), Math.max(0, Math.min(e, text.length))] as [number, number])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const r of clean) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([...r])
  }
  const out: Segment[] = []
  let at = 0
  for (const [s, e] of merged) {
    if (s > at) out.push({ text: text.slice(at, s), mark: false })
    out.push({ text: text.slice(s, e), mark: true })
    at = e
  }
  if (at < text.length || !out.length) out.push({ text: text.slice(at), mark: false })
  return out
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)
const ranges = (v: unknown) => (Array.isArray(v) ? (v.filter((r) => Array.isArray(r) && r.length === 2) as [number, number][]) : undefined)

export function toHit(item: unknown): RecordSearchHit | null {
  if (!item || typeof item !== 'object') return null
  const o = item as Record<string, unknown>
  const id = typeof o.id === 'number' || typeof o.id === 'string' ? o.id : undefined
  const type = str(o.type)
  const title = str(o.title)
  if (id === undefined || !type || !title) return null
  const m = (o.marks && typeof o.marks === 'object' ? o.marks : {}) as Record<string, unknown>
  const place = Array.isArray(o.place) ? o.place.filter((p): p is string => typeof p === 'string' && !!p.trim()) : undefined
  return {
    ...o,
    id,
    type,
    title,
    code: str(o.code),
    snippet: str(o.snippet),
    place: place?.length ? place : undefined,
    meta: str(o.meta),
    marks: { title: ranges(m.title), snippet: ranges(m.snippet) },
  }
}

export function readAnswer(answer: unknown): { hits: RecordSearchHit[]; after: string | number | null } {
  const a = (answer && typeof answer === 'object' ? answer : {}) as { items?: unknown; after?: unknown }
  const hits = Array.isArray(a.items) ? a.items.map(toHit).filter((h): h is RecordSearchHit => !!h) : []
  const after = typeof a.after === 'string' || typeof a.after === 'number' ? a.after : null
  return { hits, after }
}

export const narrowed = (hits: readonly RecordSearchHit[], type?: string) => (type ? hits.filter((h) => h.type === type) : [...hits])

export const kindOf = (types: readonly RecordSearchType[], key: string) => types.find((t) => t.key === key)

export function byKind(types: readonly RecordSearchType[], hits: readonly RecordSearchHit[]) {
  return types.map((type) => ({ type, hits: hits.filter((h) => h.type === type.key) })).filter((g) => g.hits.length > 0)
}

export const GROUP_SIZE = 5
