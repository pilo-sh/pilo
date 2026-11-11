export interface Trend {
  ticks: number[]
  up: (v: number) => number
  lines: string[]
  bars: { key: number; x: number; w: number; y: number; h: number }[]
  dots: { key: number; left: number; bottom: number }[]
  cx: (i: number) => number
}

export function trend(values: (number | null)[], line: boolean): Trend {
  const n = Math.max(values.length, 1)
  const ys = values.map((v) => v ?? 0)
  const rawMax = Math.max(0, ...ys)
  const rawMin = line ? Math.min(0, ...ys) : 0
  const rough = Math.max(rawMax - rawMin, 1e-9) / 4
  const pow = 10 ** Math.floor(Math.log10(rough))
  const f = rough / pow
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow
  const lo = Math.floor(rawMin / step) * step
  const top = Math.ceil(rawMax / step) * step
  const hi = top === lo ? lo + step : top
  const ticks: number[] = []
  for (let v = lo; v <= hi + step / 1e6; v += step) ticks.push(Math.round(v / step) * step)
  const up = (v: number) => ((v - lo) / (hi - lo)) * 100
  const cx = (i: number) => ((i + 0.5) / n) * 100
  const segs: string[][] = [[]]
  values.forEach((v, i) => {
    if (v == null) { if (segs.at(-1)!.length) segs.push([]) } else segs.at(-1)!.push(`${cx(i).toFixed(2)},${(100 - up(v)).toFixed(2)}`)
  })
  const bw = 100 / n
  const w = bw * 0.62
  return {
    ticks,
    up,
    cx,
    lines: line ? segs.filter((s) => s.length > 1).map((s) => s.join(' ')) : [],
    bars: line ? [] : values.flatMap((v, i) => (v == null ? [] : [{ key: i, x: i * bw + (bw - w) / 2, w, y: 100 - up(Math.max(v, 0)), h: Math.max(up(Math.max(v, 0)) - up(0), 0) }])),
    dots: line && n <= 14 ? values.flatMap((v, i) => (v == null ? [] : [{ key: i, left: cx(i), bottom: up(v) }])) : [],
  }
}
