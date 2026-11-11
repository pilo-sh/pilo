type Volume = { min: number; max: number; step?: number; period: 'week' | 'month' }
type Fee = { amount: number }

export const WEEKS_A_MONTH = 4.33

export function bounds(v: Volume) {
  const min = v.min
  return { min, max: Math.max(v.max, min + 1), step: v.step ?? 1 }
}

export function clampVolume(v: Volume, n: number): number {
  const b = bounds(v)
  return Number.isFinite(n) ? Math.min(b.max, Math.max(b.min, n)) : b.min
}

export const monthly = (v: Volume, n: number) => (v.period === 'week' ? Math.round(n * WEEKS_A_MONTH) : Math.round(n))

export function sums(v: Volume, n: number, cost: number, fee: Fee) {
  const units = monthly(v, n)
  const value = units * cost
  return { units, value, fee: fee.amount, net: value - fee.amount }
}

export function breakEven(v: Volume, cost: number, fee: Fee): number | null {
  if (fee.amount <= 0) return 0
  if (cost <= 0) return null
  const units = Math.ceil(fee.amount / cost)
  let n = v.period === 'week' ? Math.ceil(units / WEEKS_A_MONTH) : units
  while (n > 0 && monthly(v, n - 1) * cost >= fee.amount) n--
  while (monthly(v, n) * cost < fee.amount) n++
  return n
}

export const fraction = (v: Volume, n: number) => {
  const b = bounds(v)
  return (clampVolume(v, n) - b.min) / (b.max - b.min)
}

export function ticks(v: Volume): { value: number; at: number; phone: boolean }[] {
  const { min, max } = bounds(v)
  const rough = (max - min) / 4
  const pow = 10 ** Math.floor(Math.log10(rough))
  const f = rough / pow
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow
  const inner: number[] = []
  for (let x = Math.ceil(min / step) * step; x < max; x += step) {
    const at = (x - min) / (max - min)
    if (at > 0.08 && at < 0.92) inner.push(Math.round(x * 1000) / 1000)
  }
  const at = (x: number) => (x - min) / (max - min)
  const mid = inner.reduce<number | undefined>((m, x) => (m === undefined || Math.abs(at(x) - 0.5) < Math.abs(at(m) - 0.5) ? x : m), undefined)
  return [min, ...inner, max].map((value, i, all) => ({ value, at: at(value), phone: i === 0 || i === all.length - 1 || value === mid }))
}

export interface Char {
  key: string
  ch: string
  digit: boolean
  roll?: 'up' | 'down'
}

export function rollChars(prev: Char[], text: string, dir?: 'up' | 'down'): Char[] {
  const before = new Map(prev.map((c) => [c.key, c]))
  const chars = [...text]
  return chars.map((ch, i) => {
    const key = `${chars.length - i}:${ch}`
    const digit = /\d/.test(ch)
    const old = before.get(key)
    const roll = old ? old.roll : digit && dir ? dir : undefined
    return { key, ch, digit, ...(roll ? { roll } : {}) }
  })
}

export function moneyParts(sample: string): { prefix: string; suffix: string } {
  const m = /^([^\d]*)[\d\s.,  '’]*\d([^\d]*)$/.exec(sample)
  const clean = (s: string) => s.replace(/[\s  -]+/g, ' ').trim()
  return { prefix: clean(m?.[1] ?? ''), suffix: clean(m?.[2] ?? '') }
}

export function parseCost(text: string): number | null {
  const s = text.replace(/[\s  '’]/g, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '')
  if (!/^\d*\.?\d*$/.test(s) || !/\d/.test(s)) return null
  return Math.round(Number(s) * 100)
}

export function costText(cents: number, language: string): string {
  const units = cents / 100
  const text = Number.isInteger(units) ? String(units) : units.toFixed(2)
  return language === 'fr' ? text.replace('.', ',') : text
}
