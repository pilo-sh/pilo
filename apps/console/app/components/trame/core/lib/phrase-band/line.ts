export const FILL = 48
export const GLYPH = 4

export interface Item { text: string; repeat: boolean; last: boolean }
export interface Line { items: Item[]; seconds: number }

export function line(phrases: string[], speed?: 'slow' | 'slower'): Line {
  const letters = phrases.reduce((n, p) => n + p.length + GLYPH, 0)
  const passes = Math.max(1, Math.ceil(FILL / letters))
  const items = Array.from({ length: passes }, (_, p) => phrases.map((text, i) => ({ text, repeat: p > 0, last: p === 0 && i === phrases.length - 1 }))).flat()
  return { items, seconds: Math.round(letters * passes * (speed === 'slower' ? 1.6 : 1.1)) }
}
