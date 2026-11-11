import type { InputValue, ModelValue } from './shapes.ts'

type Line = ModelValue['lines'][number]

export const LABELS = {
  'calc.base': ['Abonnement', 'Subscription'],
  'calc.included': ['Inclus', 'Included'],
  'calc.quote': ['Sur devis', 'On quote'],
  'calc.decrease': ['Diminuer', 'Decrease'],
  'calc.increase': ['Augmenter', 'Increase'],
  'calc.upTo': ['jusqu’à {n}', 'up to {n}'],
  'calc.from': ['au-delà', 'beyond'],
  'calc.yourBand': ['Votre palier : {label}', 'Your band: {label}'],
  'calc.saving': ['Avec ces valeurs, vous payez {amount} de moins {unit}.', 'With these values you pay {amount} less {unit}.'],
  'calc.dearer': ['Avec ces valeurs, notre tarif est {amount} plus élevé {unit}.', 'With these values our price is {amount} higher {unit}.'],
  'calc.equal': ['Avec ces valeurs, les deux coûts sont identiques.', 'With these values both costs are the same.'],
  'calc.ours': ['Notre tarif', 'Our price'],
  'calc.cheaper': ['{amount} de moins {unit}', '{amount} less {unit}'],
  'calc.curve': ['Tarif selon : {label}', 'Price by: {label}'],
  'calc.receipt': ['Détail', 'Breakdown'],
} as const

export const bounds = (i: InputValue) => {
  if (i.kind === 'switch') return { min: 0, max: 1, step: 1 }
  if (i.kind === 'choice') {
    const vs = (i.options ?? []).map((o) => o.value)
    return { min: Math.min(...vs, i.default), max: Math.max(...vs, i.default), step: 1 }
  }
  const min = i.min ?? 0
  return { min, max: Math.max(i.max ?? Math.max(100, i.default * 2), min), step: i.step ?? 1 }
}

export const clamp = (i: InputValue, v: number) => {
  const b = bounds(i)
  return Number.isFinite(v) ? Math.min(b.max, Math.max(b.min, v)) : b.min
}

export const lineCost = (l: Line, units: number): number => {
  const billable = Math.max(0, units - (l.includedUnits ?? 0))
  if (l.bands?.length) {
    let prev = 0
    let sum = 0
    for (const b of l.bands) {
      const cap = b.upTo ?? Infinity
      sum += Math.max(0, Math.min(billable, cap) - prev) * b.rate
      prev = cap
      if (billable <= cap) break
    }
    return sum
  }
  return billable * (l.rate ?? 0)
}

export const totalOf = (m: ModelValue, v: Record<string, number>) => (m.base ?? 0) + m.lines.reduce((s, l) => s + lineCost(l, v[l.input] ?? 0), 0)
