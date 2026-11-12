import { dateFormat } from '../intl.ts'

export type Scale = 'day' | 'week' | 'month' | 'quarter'
export const SCALES: Scale[] = ['day', 'week', 'month', 'quarter']

const MS = 86_400_000
export interface Span { start: number; end: number }

export const dayOf = (ms: number) => Math.floor(ms / MS)
export const msOf = (day: number) => day * MS
export const fromIso = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number)
  return dayOf(Date.UTC(y!, m! - 1, d!))
}
export const toIso = (day: number) => new Date(msOf(day)).toISOString().slice(0, 10)
const parts = (day: number) => {
  const d = new Date(msOf(day))
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), w: d.getUTCDay() }
}
const monthStart = (y: number, m: number) => dayOf(Date.UTC(y, m, 1))
const monday = (day: number) => day - ((parts(day).w + 6) % 7)

export const STEP: Record<Scale, number> = { day: 1, week: 1, month: 7, quarter: 7 }
const MIN_COL: Record<Scale, number> = { day: 32, week: 56, month: 76, quarter: 112 }

export interface Column { start: number; end: number; label: string; title: string; weekend?: boolean }
export interface PlanWindow { scale: Scale; start: number; end: number; columns: Column[]; tiers: Column[]; minWidth: number }

const fmt = (locale: string, o: Intl.DateTimeFormatOptions) => dateFormat(locale, { timeZone: 'UTC', ...o })

export function windowOf(scale: Scale, anchor: number, locale: string): PlanWindow {
  const { y, m } = parts(anchor)
  const columns: Column[] = []
  const long = fmt(locale, { day: 'numeric', month: 'long', year: 'numeric' })
  if (scale === 'day' || scale === 'week') {
    const days = scale === 'day' ? 1 : 7
    const first = monday(anchor) - (scale === 'day' ? 7 : 28)
    for (let i = 0; i < (scale === 'day' ? 28 : 16); i++) {
      const start = first + i * days
      const p = parts(start)
      columns.push({ start, end: start + days, label: String(p.d), title: long.format(msOf(start)), ...(scale === 'day' && (p.w === 0 || p.w === 6) ? { weekend: true } : {}) })
    }
  } else {
    const months = scale === 'month' ? 1 : 3
    const from = scale === 'month' ? m - 2 : Math.floor(m / 3) * 3 - 3
    const short = fmt(locale, { month: 'short' })
    const year = fmt(locale, { month: 'long', year: 'numeric' })
    for (let i = 0; i < (scale === 'month' ? 12 : 8); i++) {
      const start = monthStart(y, from + i * months)
      const end = monthStart(y, from + (i + 1) * months)
      const q = Math.floor(parts(start).m / 3) + 1
      columns.push({ start, end, label: scale === 'month' ? short.format(msOf(start)) : `Q${q}`, title: scale === 'month' ? year.format(msOf(start)) : `Q${q} ${parts(start).y}` })
    }
  }
  const tierOf = scale === 'day' || scale === 'week' ? fmt(locale, { month: 'long', year: 'numeric' }) : fmt(locale, { year: 'numeric' })
  const tiers: Column[] = []
  for (const c of columns) {
    const label = tierOf.format(msOf(c.start))
    const last = tiers[tiers.length - 1]
    if (last && last.label === label) last.end = c.end
    else tiers.push({ start: c.start, end: c.end, label, title: label })
  }
  return { scale, start: columns[0]!.start, end: columns[columns.length - 1]!.end, columns, tiers, minWidth: columns.length * MIN_COL[scale] }
}

export function shift(scale: Scale, anchor: number, dir: number): number {
  const { y, m } = parts(anchor)
  if (scale === 'day') return anchor + 28 * dir
  if (scale === 'week') return anchor + 84 * dir
  return monthStart(y, m + (scale === 'month' ? 6 : 12) * dir)
}

const round = (x: number) => Math.round(x * 1e4) / 1e4
export const at = (w: PlanWindow, day: number) => round(Math.max(0, Math.min(100, ((day - w.start) / (w.end - w.start)) * 100)))
export function place(w: PlanWindow, s: Span) {
  const shown = s.end + 1 > w.start && s.start < w.end
  const left = at(w, s.start)
  return { shown, before: s.end + 1 <= w.start, after: s.start >= w.end, left, width: round(at(w, s.end + 1) - left), cutStart: s.start < w.start, cutEnd: s.end + 1 > w.end }
}

export interface PlanItem { id: string; parentId?: string; label: string; start?: number; end?: number; progress?: number }
export interface PlanNode<R extends PlanItem = PlanItem> {
  row: R
  index: number
  depth: number
  group: boolean
  span: Span | null
  progress: number | null
}

export const spanOf = (r: PlanItem): Span | null =>
  r.start != null && r.end != null && r.end >= r.start ? { start: dayOf(r.start), end: dayOf(r.end) } : null

export function planTree<R extends PlanItem>(rows: R[], folded: ReadonlySet<string>, moved: Readonly<Record<string, Span>>) {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const kids = new Map<string, R[]>()
  for (const r of rows) if (r.parentId && byId.has(r.parentId) && r.parentId !== r.id) kids.set(r.parentId, [...(kids.get(r.parentId) ?? []), r])
  const leaves = (id: string, seen = new Set<string>()): R[] => {
    if (seen.has(id)) return []
    seen.add(id)
    const k = kids.get(id)
    return k ? k.flatMap((c) => leaves(c.id, seen)) : [byId.get(id)!]
  }
  const own = (r: R) => moved[r.id] ?? spanOf(r)
  const depthOf = (r: R) => {
    const seen = new Set([r.id])
    let id = r.parentId
    while (id && byId.has(id) && !seen.has(id)) (seen.add(id), (id = byId.get(id)!.parentId))
    return Math.min(4, seen.size - 1)
  }
  const all: PlanNode<R>[] = rows.map((row, index) => {
    const group = kids.has(row.id)
    if (!group) return { row, index, depth: depthOf(row), group, span: own(row), progress: row.progress ?? null }
    const timed = leaves(row.id).map((r) => ({ r, s: own(r) })).filter((x): x is { r: R; s: Span } => !!x.s)
    const span = timed.length ? { start: Math.min(...timed.map((x) => x.s.start)), end: Math.max(...timed.map((x) => x.s.end)) } : null
    const weight = timed.reduce((n, x) => n + x.s.end - x.s.start + 1, 0)
    const progress = timed.some((x) => x.r.progress != null) && weight
      ? Math.round(timed.reduce((n, x) => n + (x.r.progress ?? 0) * (x.s.end - x.s.start + 1), 0) / weight)
      : null
    return { row, index, depth: depthOf(row), group, span, progress }
  })
  const hidden = (r: R) => {
    const seen = new Set<string>()
    let id = r.parentId
    while (id && !seen.has(id)) {
      if (folded.has(id)) return true
      seen.add(id)
      id = byId.get(id)?.parentId
    }
    return false
  }
  return { all, shown: all.filter((n) => !hidden(n.row)) }
}

export function homeOf(rows: PlanItem[], today: number | null): number {
  const spans = rows.map(spanOf).filter((s): s is Span => !!s)
  if (!spans.length) return today ?? 0
  const first = Math.min(...spans.map((s) => s.start))
  const last = Math.max(...spans.map((s) => s.end))
  return today != null && today >= first && today <= last ? today : first
}

export const moveBy = (s: Span, days: number): Span => ({ start: s.start + days, end: s.end + days })
export const endBy = (s: Span, days: number): Span => ({ start: s.start, end: Math.max(s.start, s.end + days) })
export const startBy = (s: Span, days: number): Span => ({ start: Math.min(s.end, s.start + days), end: s.end })
export const sameSpan = (a?: Span | null, b?: Span | null) => !!a && !!b && a.start === b.start && a.end === b.end
export const snap = (days: number, scale: Scale) => Math.round(days / STEP[scale]) * STEP[scale] || 0

export function spanWords(s: Span, locale: string): string {
  const day = fmt(locale, { day: 'numeric', month: 'short' })
  const full = fmt(locale, { day: 'numeric', month: 'short', year: 'numeric' })
  if (s.start === s.end) return full.format(msOf(s.start))
  return `${day.format(msOf(s.start))} – ${full.format(msOf(s.end))}`
}

export const VIRTUAL_FROM = 200
export const FIRST_SLICE = 60
export function slice(total: number, top: number, height: number, row: number, overscan = 12): [number, number] {
  if (total <= VIRTUAL_FROM) return [0, total]
  if (!height) return [0, Math.min(total, FIRST_SLICE)]
  const from = Math.max(0, Math.floor(top / row) - overscan)
  return [from, Math.min(total, Math.ceil((top + height) / row) + overscan)]
}
