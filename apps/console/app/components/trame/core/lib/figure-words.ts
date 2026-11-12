const NUMBER = /^(\D*?)(\d+(?:[\s  ]\d{3})*(?:[.,]\d{1,2})?)(.*)$/

export function countedFigure(v: string, locale: string): { prefix: string; value: number; decimals: number; suffix: string } | null {
  const m = NUMBER.exec(v.trim())
  if (!m) return null
  if (/^\s*[/:]/.test(m[3]!) || /^(?:19|20)\d{2}$/.test(m[2]!)) return null
  const raw = m[2]!
  const n = Number(raw.replace(/[\s  ]/g, '').replace(',', '.'))
  const decimals = /[.,]\d+$/.test(raw) ? raw.split(/[.,]/).pop()!.length : 0
  const back = new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n)
  const strip = (s: string) => s.replace(/\s/g, '')
  return Number.isFinite(n) && strip(back) === strip(raw) ? { prefix: m[1]!, value: n, decimals, suffix: m[3]! } : null
}

const single = (v: string, locale: string) => {
  const c = countedFigure(v, locale)
  return !!c && !/\d/.test(c.suffix)
}
export const wordyFigure = (v: string) => /\s/.test(v.trim()) && !single(v, 'fr-FR') && !single(v, 'en-US')
