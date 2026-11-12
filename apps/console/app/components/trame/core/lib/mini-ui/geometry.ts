export const W = 100
export const H = 40

const r = (n: number) => Math.round(n * 100) / 100

export function curve(values: number[], pad = 4) {
  const v = values.length > 1 ? values : [values[0] ?? 0, values[0] ?? 0]
  const min = Math.min(...v)
  const span = Math.max(...v) - min || 1
  const p = v.map((y, i) => [(i * W) / (v.length - 1), pad + (1 - (y - min) / span) * (H - pad * 2)] as const)
  let line = `M${r(p[0]![0])},${r(p[0]![1])}`
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i]!
    const b = p[i]!
    const c = p[i + 1]!
    const d = p[i + 2] ?? c
    line += ` C${r(b[0] + (c[0] - a[0]) / 6)},${r(b[1] + (c[1] - a[1]) / 6)} ${r(c[0] - (d[0] - b[0]) / 6)},${r(c[1] - (d[1] - b[1]) / 6)} ${r(c[0])},${r(c[1])}`
  }
  const last = p[p.length - 1]!
  return { line, area: `${line} L${W},${H} L0,${H} Z`, end: { x: r((last[0] / W) * 100), y: r((last[1] / H) * 100) } }
}

export const initial = (name?: string) => (name?.trim()[0] ?? '·').toUpperCase()

export const badgeOf = (tone?: string) => (tone === 'success' || tone === 'warning' || tone === 'info' ? tone : 'secondary')

export const localeOf = (language: string) => (language === 'fr' ? 'fr-FR' : 'en-US')

export const EDGES = { success: 'border-s-success', warning: 'border-s-warning', info: 'border-s-info', neutral: 'border-s-brand' }

export const TINTS = {
  keyword: 'text-brand-text',
  string: 'text-success-foreground',
  number: 'text-info-foreground',
  comment: 'text-muted-foreground italic',
  key: 'text-info-foreground',
  call: 'font-semibold text-foreground',
}

export const TOPS = { success: 'border-t-success', warning: 'border-t-warning', info: 'border-t-info', neutral: 'border-t-brand' }

export const DOTS = { success: 'bg-success', warning: 'bg-warning', info: 'bg-info', neutral: 'bg-brand' }
