export interface Span { wide: 2 | 3 | 4 | 6; mid: 1 | 2 }

export function spans(n: number): Span[] {
  const mid = (i: number): 1 | 2 => (n % 2 === 1 && i === 0 ? 2 : 1)
  let wide: Span['wide'][]
  if (n <= 1) wide = [6]
  else if (n === 3) wide = [2, 2, 2]
  else {
    const rest = n - 2
    const halves = rest % 3 === 1 ? 4 : rest % 3 === 2 ? 2 : 0
    wide = [4, 2, ...Array<2>(rest - halves).fill(2), ...Array<3>(halves).fill(3)]
  }
  return wide.slice(0, Math.max(n, 0)).map((w, i) => ({ wide: w, mid: mid(i) }))
}

export interface PlotPoint { i: number; left: number; current?: number; previous?: number }

export interface Plot {
  line: string
  area: string
  before: string | null
  points: PlotPoint[]
}

const r2 = (v: number) => Math.round(v * 100) / 100

export function plot(series: number[], previous?: number[] | null): Plot {
  const before = previous && previous.length > 1 ? previous : null
  const n = Math.max(series.length, before?.length ?? 0)
  const all = [...series, ...(before ?? [])]
  const min = Math.min(...all)
  const max = Math.max(...all)
  const pad = max > min ? (max - min) / 10 : Math.max(Math.abs(max) / 10, 1)
  const lo = min >= 0 && min - pad < 0 ? 0 : min - pad
  const hi = max + pad
  const x = (i: number) => (n > 1 ? r2((i / (n - 1)) * 100) : 0)
  const y = (v: number) => r2(100 - ((v - lo) / (hi - lo)) * 100)
  const path = (vs: number[]) => vs.map((v, i) => `${x(i)},${y(v)}`).join(' ')
  const line = path(series)
  return {
    line,
    area: `${x(0)},100 ${line} ${x(series.length - 1)},100`,
    before: before ? path(before) : null,
    points: Array.from({ length: n }, (_, i) => ({
      i,
      left: x(i),
      ...(i < series.length ? { current: y(series[i]!) } : {}),
      ...(before && i < before.length ? { previous: y(before[i]!) } : {}),
    })),
  }
}

export function axisMarks(axis: string[] | undefined): { label: string; left: number; anchor: 'start' | 'middle' | 'end' }[] {
  if (!axis || axis.length < 2) return []
  const last = axis.length - 1
  return axis.map((label, k) => ({ label, left: r2((k / last) * 100), anchor: k === 0 ? 'start' : k === last ? 'end' : 'middle' }))
}

export function reading(v: number, unit: string | undefined, locale: string): string {
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(v)
  if (!unit) return n
  return unit === '%' ? (locale.startsWith('fr') ? `${n} %` : `${n}%`) : `${n} ${unit}`
}
