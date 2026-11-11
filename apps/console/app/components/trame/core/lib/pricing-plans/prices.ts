export type Amount = { key: string; text: string; unit: string }
export type PricedPlan = { price?: number; prices?: Record<string, number>; priceLabel?: string; unit?: string }
export type PlanPeriod = { key: string; unit?: string }
type Words = { money: (cents: number) => string; label: (key: string) => string }

export const amountsFor = (ctx: Words, periodList: PlanPeriod[]) => {
  const money = (cents: number) => ctx.money(cents).replace(/[.,]00(?=\D*$)/, '')
  const unitOf = (key: string, own?: string) => {
    if (own) return own
    if (key === 'monthly') return ctx.label('price.perMonth')
    if (key === 'yearly') return ctx.label('price.perYear')
    return ''
  }
  return (plan: PricedPlan): Amount[] => {
    if (plan.priceLabel) return [{ key: '*', text: plan.priceLabel, unit: '' }]
    if (!periodList.length) {
      const cents = plan.price ?? Object.values(plan.prices ?? {})[0]
      return cents === undefined ? [] : [{ key: '', text: money(cents), unit: plan.unit ?? '' }]
    }
    return periodList.flatMap((p) => {
      const cents = plan.prices?.[p.key] ?? plan.price
      return cents === undefined ? [] : [{ key: p.key, text: money(cents), unit: unitOf(p.key, p.unit) }]
    })
  }
}

export const firstPeriod = (periodList: PlanPeriod[], wanted?: string) => periodList.find((p) => p.key === wanted)?.key ?? periodList[0]?.key ?? ''

export const stripOf = <P extends PricedPlan>(plans: P[], amounts: (plan: P) => Amount[]) => {
  const last = plans.at(-1)
  return plans.length > 1 && last && !(amounts(last).length > 0 && !last.priceLabel) ? last : null
}

export const cardGridFor = (m: number) => (m === 1 ? 'mx-auto max-w-md' : m === 2 ? 'mx-auto max-w-4xl md:grid-cols-2' : m === 3 ? 'lg:grid-cols-3' : 'md:grid-cols-2 xl:grid-cols-4')
