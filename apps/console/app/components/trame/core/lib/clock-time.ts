const WORDS: Record<string, number> = { noon: 720, midday: 720, midi: 720, midnight: 0, minuit: 0 }

const CLOCK = /^(\d{1,2})(?:\s*(?:[:.]|h)\s*(\d{2})?)?\s*(?:([ap])\.?\s*m\.?)?$/i

export function clockMinutes(text: string): number | null {
  const s = text.trim().toLowerCase()
  if (s in WORDS) return WORDS[s]!
  const m = CLOCK.exec(s)
  if (!m) return null
  let h = Number(m[1])
  const min = m[2] ? Number(m[2]) : 0
  const half = m[3]
  if (min > 59) return null
  if (half) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (half === 'p' ? 12 : 0)
  } else if (h > 23) return null
  if (!half && m[2] === undefined && !/[:.h]/.test(s)) return null
  return h * 60 + min
}

export function byClock<T>(items: readonly T[], time: (item: T) => string): T[] {
  const keyed = items.map((item, i) => ({ item, i, at: clockMinutes(time(item)) }))
  if (keyed.some((k) => k.at === null)) return [...items]
  return keyed.sort((a, b) => a.at! - b.at! || a.i - b.i).map((k) => k.item)
}
