import { dateFormat } from '@/components/trame/core/intl.ts'

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type Day = (typeof DAYS)[number]
export interface Range { from: string; to: string }
export interface DayState { day: Day; open: boolean; ranges: Range[] }
export interface ExceptionState { key: string; date: string; label: string; open: boolean; ranges: Range[] }

export const DEFAULT_RANGE: Range = { from: '09:00', to: '18:00' }

export const weekOrder = (first?: 'mon' | 'sun'): Day[] => (first === 'sun' ? ['sun', ...DAYS.slice(0, 6)] : [...DAYS])

export function weekState(week: readonly { day: Day; ranges: readonly Range[] }[], first?: 'mon' | 'sun'): DayState[] {
  return weekOrder(first).map((day) => {
    const ranges = week.find((w) => w.day === day)?.ranges ?? []
    return { day, open: ranges.length > 0, ranges: ranges.map((r) => ({ ...r })) }
  })
}

export function exceptionsState(exceptions: readonly { date: string; label?: string; ranges: readonly Range[] }[] | undefined): ExceptionState[] {
  return (exceptions ?? []).map((e, i) => ({ key: `x${i}`, date: e.date, label: e.label ?? '', open: e.ranges.length > 0, ranges: e.ranges.map((r) => ({ ...r })) }))
}

export const overnight = (r: Range) => r.to < r.from
export const emptyRange = (r: Range) => r.from === r.to

export function nextRange(ranges: readonly Range[]): Range {
  const last = ranges[ranges.length - 1]
  if (!last) return { ...DEFAULT_RANGE }
  const [h, m] = last.to.split(':').map(Number) as [number, number]
  const start = Math.min(h + 1, 21)
  const pad = (n: number) => String(n).padStart(2, '0')
  return { from: `${pad(start)}:${pad(m)}`, to: `${pad(Math.min(start + 2, 23))}:${pad(m)}` }
}

const locale = (language: string) => (language === 'fr' ? 'fr-FR' : 'en-GB')
const MONDAY = Date.UTC(2024, 0, 1)

export function dayName(day: Day, language: string, short = false): string {
  const d = new Date(MONDAY + DAYS.indexOf(day) * 86_400_000)
  return dateFormat(locale(language), { weekday: short ? 'short' : 'long', timeZone: 'UTC' }).format(d)
}

export function dateWords(date: string, language: string): { full: string; weekday: string; day: string; month: string } {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null
  if (!d || Number.isNaN(d.getTime())) return { full: date, weekday: '', day: date, month: '' }
  const f = (o: Intl.DateTimeFormatOptions) => dateFormat(locale(language), { ...o, timeZone: 'UTC' }).format(d)
  return { full: f({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), weekday: f({ weekday: 'short' }), day: f({ day: 'numeric' }), month: f({ month: 'short' }) }
}

export const rangesWords = (ranges: readonly Range[], sep = ', ') => ranges.map((r) => `${r.from}–${r.to}`).join(sep)

const list = (v: unknown): string[] => (v === undefined ? [] : Array.isArray(v) ? v.map(String) : [String(v)])
const pairs = (from: unknown, to: unknown): Range[] => {
  const a = list(from)
  const b = list(to)
  return a.map((f, i) => ({ from: f, to: b[i] ?? '' })).filter((r) => r.from && r.to)
}

export function hoursPayload(fields: Record<string, unknown>): { week: Record<Day, Range[]>; exceptions: { date: string; label?: string; ranges: Range[] }[]; accepting?: boolean } {
  const week = {} as Record<Day, Range[]>
  for (const day of DAYS) week[day] = fields[`${day}.open`] ? pairs(fields[`${day}.from`], fields[`${day}.to`]) : []
  const indexes = new Set<number>()
  for (const key of Object.keys(fields)) {
    const m = /^ex(\d+)\.date$/.exec(key)
    if (m) indexes.add(Number(m[1]))
  }
  const exceptions = [...indexes]
    .sort((a, b) => a - b)
    .map((i) => {
      const date = String(fields[`ex${i}.date`] ?? '')
      const label = String(fields[`ex${i}.label`] ?? '').trim()
      const ranges = fields[`ex${i}.open`] ? pairs(fields[`ex${i}.from`], fields[`ex${i}.to`]) : []
      return { date, ...(label ? { label } : {}), ranges }
    })
    .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const out: ReturnType<typeof hoursPayload> = { week, exceptions }
  if ('accepting' in fields || 'accepting:shown' in fields) out.accepting = !!fields.accepting
  return out
}
