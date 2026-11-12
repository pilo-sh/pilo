import { dateFormat } from '../intl.ts'

export const utcDay = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d!))
}

const FULL = { day: 'numeric', month: 'long', year: 'numeric' } as const

export function eventDates(startsAt: string, endsAt: string | undefined, language: string) {
  const locale = language === 'fr' ? 'fr-FR' : 'en-GB'
  const fmt = (o: Intl.DateTimeFormatOptions) => dateFormat(locale, { timeZone: 'UTC', ...o })
  const start = utcDay(startsAt)
  const valid = Number.isFinite(start.getTime())
  const e = endsAt ? utcDay(endsAt) : null
  const end = e && e.getTime() > start.getTime() ? e : null
  const dateText = !valid ? startsAt : end ? fmt(FULL).formatRange(start, end) : fmt(FULL).format(start)
  const sameMonth = !!end && end.getUTCMonth() === start.getUTCMonth() && end.getUTCFullYear() === start.getUTCFullYear()
  const numerals = !valid ? startsAt : sameMonth ? `${start.getUTCDate()}–${end!.getUTCDate()}` : String(start.getUTCDate())
  const under = !valid ? '' : !end || sameMonth ? fmt({ month: 'long', year: 'numeric' }).format(start) : dateText
  const iso = valid ? startsAt.slice(0, 10) : undefined
  return { dateText, numerals, under, iso }
}

export function daysTo(startsAt: string, today: Date | null) {
  if (!today) return null
  const days = Math.round((utcDay(startsAt).getTime() - today.getTime()) / 86400000)
  return Number.isFinite(days) ? days : null
}
