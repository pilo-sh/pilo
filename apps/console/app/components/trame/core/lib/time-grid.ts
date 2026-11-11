export interface TimedEvent {
  id: string | number
  start: string
  end?: string
}

export interface Segment<E extends TimedEvent = TimedEvent> {
  e: E
  day: string
  from: number
  to: number
  before: boolean
  after: boolean
}

export interface Placed<E extends TimedEvent = TimedEvent> extends Segment<E> {
  lane: number
  of: number
}

const DAY = 1440
const DAY_MS = 86400000

export const hasTime = (s: string) => s.length >= 16
export const dayOf = (s: string) => s.slice(0, 10)
const minutes = (s: string) => Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16))
const dayNumber = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / DAY_MS
const isoOf = (n: number) => (Number.isFinite(n) ? new Date(n * DAY_MS).toISOString().slice(0, 10) : '')

export const addDays = (day: string, n: number) => isoOf(dayNumber(dayOf(day)) + n)

export function weekOf(day: string): string[] {
  const n = dayNumber(dayOf(day))
  const monday = n - ((new Date(n * DAY_MS).getUTCDay() + 6) % 7)
  return Array.from({ length: 7 }, (_, i) => isoOf(monday + i))
}

export function segments<E extends TimedEvent>(events: E[], days: string[]) {
  const timed: Segment<E>[] = []
  const allDay: { e: E; day: string }[] = []
  const ordered = [...events].sort((a, b) => a.start.localeCompare(b.start) || String(a.id).localeCompare(String(b.id)))
  for (const e of ordered) {
    if (!hasTime(e.start)) {
      const last = e.end ? dayOf(e.end) : dayOf(e.start)
      for (const day of days) if (day >= dayOf(e.start) && day <= last) allDay.push({ e, day })
      continue
    }
    const a = dayNumber(dayOf(e.start)) * DAY + minutes(e.start)
    let b = e.end && hasTime(e.end) ? dayNumber(dayOf(e.end)) * DAY + minutes(e.end) : a + 60
    if (b <= a) b = a + 60
    for (const day of days) {
      const d0 = dayNumber(day) * DAY
      const from = Math.max(a, d0)
      const to = Math.min(b, d0 + DAY)
      if (to > from) timed.push({ e, day, from: from - d0, to: to - d0, before: a < d0, after: b > d0 + DAY })
    }
  }
  return { timed, allDay }
}

export function hourWindow(list: { from: number; to: number }[], fallback: [number, number] = [8, 18]) {
  let from = fallback[0]
  let to = fallback[1]
  for (const s of list) {
    from = Math.min(from, Math.floor(s.from / 60))
    to = Math.max(to, Math.ceil(s.to / 60))
  }
  return { from: Math.max(0, from), to: Math.min(24, Math.max(to, from + 1)) }
}

export function lanes<E extends TimedEvent>(list: Segment<E>[]): Placed<E>[] {
  const ordered = [...list].sort((p, q) => p.from - q.from || q.to - p.to || String(p.e.id).localeCompare(String(q.e.id)))
  const out: Placed<E>[] = []
  let group: Placed<E>[] = []
  let ends: number[] = []
  let groupEnd = -1
  const close = () => {
    for (const p of group) p.of = ends.length
    group = []
    ends = []
  }
  for (const s of ordered) {
    if (s.from >= groupEnd) close()
    let lane = ends.findIndex((end) => end <= s.from)
    if (lane < 0) { lane = ends.length; ends.push(s.to) } else ends[lane] = s.to
    const p = { ...s, lane, of: 1 }
    group.push(p)
    out.push(p)
    groupEnd = Math.max(groupEnd, s.to)
  }
  close()
  return out
}

export function place(s: { from: number; to: number }, axis: { from: number }, hour: number, min = 1.25) {
  return { top: ((s.from - axis.from * 60) / 60) * hour, height: Math.max(((s.to - s.from) / 60) * hour, min) }
}

export function nowOf(today?: string) {
  return today && hasTime(today) ? { day: dayOf(today), minute: minutes(today) } : null
}

export function timeGrid<E extends TimedEvent>(events: E[], days: string[]) {
  const { timed, allDay } = segments(events, days)
  const axis = hourWindow(timed)
  const span = axis.to - axis.from
  const hour = span <= 11 ? 3.5 : span <= 16 ? 3 : 2.5
  const columns = days.map((day) => {
    const mine = timed.filter((s) => s.day === day)
    const all = allDay.filter((a) => a.day === day).map((a) => a.e)
    const entries = [
      ...all.map((e) => ({ e, allDay: true, before: false, after: false })),
      ...mine.map((s) => ({ e: s.e, allDay: false, before: s.before, after: s.after })),
    ]
    return { day, placed: lanes(mine), allDay: all, entries }
  })
  const count = new Set([...timed, ...allDay].map((x) => x.e.id)).size
  return { axis, hour, columns, count }
}

export const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`
