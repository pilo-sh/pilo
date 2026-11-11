import type { PersonRecord } from '@/components/trame/core/records.ts'

type Card = { kind: 'film' } | { kind: 'quote'; text: string; source?: string }

export const LABELS: Record<string, [string, string]> = {
  'wall.play': ['Voir l’histoire de {name}', 'Play {name}’s story'],
  'wall.playFor': ['Voir l’histoire de {name} ({duration})', 'Play {name}’s story ({duration})'],
  'wall.row': ['Témoignages, rangée {row}', 'Testimonials, row {row}'],
  'wall.list': ['Témoignages', 'Testimonials'],
  'wall.previous': ['Précédents, rangée {row}', 'Previous, row {row}'],
  'wall.next': ['Suivants, rangée {row}', 'Next, row {row}'],
  'wall.more': ['Voir plus', 'Show more'],
  'wall.less': ['Voir moins', 'Show fewer'],
  'wall.outOf': ['{rating} sur 5', '{rating} out of 5'],
}

export const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
export const who = (p: PersonRecord) => [p.role, p.company].filter(Boolean).join(', ')
export const rowsOf = <T>(items: T[]): T[][] => {
  if (items.length < 6) return [items]
  const half = Math.ceil(items.length / 2)
  return [items.slice(0, half), items.slice(half)]
}

const height = (item: Card) =>
  item.kind === 'film' ? 510 : 192 + Math.ceil(item.text.length / 33) * 33 + (item.source ? 32 : 0)
export const columnsOf = <T extends Card>(items: T[], count = 3): { item: T; i: number }[][] => {
  const n = Math.min(count, items.length)
  const h = items.map(height)
  const at = items.map(() => 0)
  const sums = () => Array.from({ length: n }, (_, c) => h.reduce((t, x, i) => (at[i] === c ? t + x : t), 0))
  const sum = Array.from({ length: n }, () => 0)
  items.forEach((_, i) => {
    const c = sum.indexOf(Math.min(...sum))
    at[i] = c
    sum[c] = sum[c]! + h[i]!
  })
  const tallest = () => Math.max(...sums())
  for (let round = 0; round < 64; round++) {
    const before = tallest()
    let best: (() => void) | null = null
    let bestH = before
    const tryIt = (apply: () => void, undo: () => void) => {
      apply()
      const t = tallest()
      if (t < bestH - 1 && sums().every((x) => x > 0)) { bestH = t; best = apply }
      undo()
    }
    for (let i = 0; i < items.length; i++) {
      const from = at[i]!
      for (let c = 0; c < n; c++) if (c !== from) tryIt(() => { at[i] = c }, () => { at[i] = from })
      for (let j = i + 1; j < items.length; j++) {
        const a = at[i]!
        const b = at[j]!
        if (a !== b) tryIt(() => { at[i] = b; at[j] = a }, () => { at[i] = a; at[j] = b })
      }
    }
    if (!best) break
    ;(best as () => void)()
  }
  return Array.from({ length: n }, (_, c) => items.flatMap((item, i) => (at[i] === c ? [{ item, i }] : [])))
}

export function railEnds(el: HTMLElement): { atStart: boolean; atEnd: boolean } {
  const first = el.firstElementChild as HTMLElement | null
  let start = 0
  if (first) {
    const pad = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0
    const left = first.getBoundingClientRect().left - el.getBoundingClientRect().left - el.clientLeft + el.scrollLeft
    start = Math.max(0, left - pad)
  }
  return {
    atStart: el.scrollLeft <= start + 8,
    atEnd: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8,
  }
}
