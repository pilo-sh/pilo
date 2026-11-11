import { dateFormat } from '@/components/trame/core/intl.ts'

function parse(iso: string) {
  const at = Date.parse(iso)
  const m = /([+-])(\d{2}):(\d{2})$/.exec(iso)
  const offset = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0
  return { at, wall: new Date((Number.isNaN(at) ? 0 : at) + offset * 60_000) }
}

export function endWords(iso: string, language: string): string {
  const { at, wall } = parse(iso)
  if (Number.isNaN(at)) return ''
  const time = wall.getUTCHours() === 23 && wall.getUTCMinutes() === 59
  return dateFormat(language === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(time ? {} : { hour: '2-digit', minute: '2-digit' }), timeZone: 'UTC' }).format(wall)
}

export function hasEnded(iso: string | undefined, now: number | null): boolean {
  if (!iso || now === null) return false
  const { at } = parse(iso)
  return !Number.isNaN(at) && now >= at
}

export function asOfTime(asOf: string | undefined): number | null {
  const t = asOf ? Date.parse(asOf) : NaN
  return Number.isNaN(t) ? null : t
}
