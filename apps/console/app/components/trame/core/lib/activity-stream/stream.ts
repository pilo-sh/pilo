export const BEHIND = 4

export function ago(at: string, now: number, locale: string) {
  if (!Number.isFinite(Date.parse(at)) || !Number.isFinite(now)) return at
  const s = Math.min(0, Math.round((Date.parse(at) - now) / 1000))
  const abs = -s
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' })
  if (abs < 45) return rtf.format(0, 'second')
  if (abs < 45 * 60) return rtf.format(Math.round(s / 60), 'minute')
  if (abs < 22 * 3600) return rtf.format(Math.round(s / 3600), 'hour')
  if (abs < 6 * 86400) return rtf.format(Math.round(s / 86400), 'day')
  if (abs < 28 * 86400) return rtf.format(Math.round(s / 604800), 'week')
  if (abs < 330 * 86400) return rtf.format(Math.round(s / 2629800), 'month')
  return rtf.format(Math.round(s / 31557600), 'year')
}

export const instant = (asOf: string | undefined) => {
  const n = asOf ? Date.parse(asOf) : NaN
  return Number.isFinite(n) ? n : Date.now()
}

export function arrivals(prev: { id: string | number }[] | undefined, next: { id: string | number }[]) {
  if (!prev) return []
  const known = new Set(prev.map((e) => String(e.id)))
  const fresh: string[] = []
  for (const e of next) {
    if (known.has(String(e.id))) break
    fresh.push(String(e.id))
  }
  return fresh
}

export const depthOf = (i: number) => Math.min(i, BEHIND)

const rows = (list: HTMLElement, ids: readonly { id: string | number }[]) =>
  [...list.children].slice(0, ids.length).map((el, i) => [String(ids[i]!.id), el as HTMLElement] as const)
export const tops = (list: HTMLElement, ids: readonly { id: string | number }[]) =>
  new Map(rows(list, ids).map(([id, el]) => [id, el.offsetTop]))

export function settle(list: HTMLElement, ids: readonly { id: string | number }[], before: Map<string, number>, fresh: Set<string>) {
  const moved: HTMLElement[] = []
  for (const [id, el] of rows(list, ids)) {
    const was = before.get(id)
    const dy = fresh.has(id) ? null : was === undefined ? 0 : was - el.offsetTop
    if (dy === 0) continue
    el.style.transition = 'none'
    el.style.translate = dy === null ? '0 -1rem' : `0 ${dy}px`
    if (dy === null) el.style.opacity = '0'
    moved.push(el)
  }
  if (!moved.length) return
  void list.offsetHeight
  for (const el of moved) {
    el.style.transition = ''
    el.style.translate = ''
    el.style.opacity = ''
  }
}
