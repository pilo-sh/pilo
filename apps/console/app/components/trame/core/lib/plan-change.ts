import type { PlanOptionRecord, PlanRecord } from '../records.ts'
import { dateFormat } from '../intl.ts'

export type Cycle = PlanOptionRecord['cycle']
export const CYCLES: Cycle[] = ['month', 'year']

export interface PlanEntry {
  plan: PlanRecord
  option: PlanOptionRecord
  planIndex: number
  index: number
}

export function entriesOf(plans: PlanRecord[]): PlanEntry[] {
  const out: PlanEntry[] = []
  plans.forEach((plan, planIndex) => {
    const sorted = [...plan.options].sort((a, b) => CYCLES.indexOf(a.cycle) - CYCLES.indexOf(b.cycle))
    for (const option of sorted) out.push({ plan, option, planIndex, index: out.length })
  })
  return out
}

export const cyclesOf = (plans: PlanRecord[]): Cycle[] => CYCLES.filter((c) => plans.some((p) => p.options.some((o) => o.cycle === c)))

export const optionIn = (plan: PlanRecord, cycle: Cycle) => plan.options.find((o) => o.cycle === cycle)

export const findEntry = (entries: PlanEntry[], id: string | null | undefined) => entries.find((e) => e.option.id === id)

export function startCycle(plans: PlanRecord[], currentId: string): Cycle {
  const cycles = cyclesOf(plans)
  const own = findEntry(entriesOf(plans), currentId)?.option.cycle
  return own && cycles.includes(own) ? own : cycles[0]!
}

export function startPick(plans: PlanRecord[], currentId: string): { cycle: Cycle; pick: string | null } {
  const entries = entriesOf(plans)
  const cur = findEntry(entries, currentId)
  const cycle = startCycle(plans, currentId)
  const others = entries.filter((e) => e.option.id !== currentId)
  const same = others.filter((e) => e.option.cycle === cycle)
  const at = cur?.planIndex ?? -1
  const pick = same.find((e) => e.planIndex > at) ?? [...same].reverse().find((e) => e.planIndex < at) ?? same[0] ?? others[0]
  return { cycle: pick?.option.cycle ?? cycle, pick: pick?.option.id ?? null }
}

export type Move = 'current' | 'upgrade' | 'downgrade' | 'switch' | 'to-year' | 'to-month'

export function moveOf(target: PlanEntry, current: PlanEntry | undefined): Move {
  if (!current) return 'switch'
  if (target.option.id === current.option.id) return 'current'
  if (target.plan.id === current.plan.id) return target.option.cycle === 'year' ? 'to-year' : 'to-month'
  const monthly = (e: PlanEntry) => (e.option.cycle === 'year' ? e.option.price / 12 : e.option.price)
  const a = monthly(target)
  const b = monthly(current)
  return a > b ? 'upgrade' : a < b ? 'downgrade' : 'switch'
}

export const MOVE_LABEL: Record<Move, string> = {
  current: 'pc.current',
  upgrade: 'pc.upgrade',
  downgrade: 'pc.downgrade',
  switch: 'pc.switch',
  'to-year': 'pc.toYear',
  'to-month': 'pc.toMonth',
}

export function dayText(iso: string, language: string | undefined): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return iso
  return dateFormat(language === 'fr' ? 'fr-FR' : 'en-US', { timeZone: 'UTC', dateStyle: 'long' }).format(d)
}

export function rowsOf(plans: PlanRecord[]) {
  const limits: string[] = []
  const features: string[] = []
  for (const p of plans) {
    for (const l of p.limits ?? []) if (!limits.includes(l.label)) limits.push(l.label)
    for (const f of p.features ?? []) if (!features.includes(f)) features.push(f)
  }
  return { limits, features }
}

export const LABELS: Record<string, [string, string]> = {
  'pc.title': ['Changer d’offre', 'Change plan'],
  'pc.cycle': ['Facturation', 'Billing'],
  'pc.month': ['Mensuelle', 'Monthly'],
  'pc.year': ['Annuelle', 'Yearly'],
  'pc.per.month': ['/ mois', '/ month'],
  'pc.per.year': ['/ an', '/ year'],
  'pc.plans': ['Offres', 'Plans'],
  'pc.current': ['Offre actuelle', 'Current plan'],
  'pc.currentShort': ['Actuelle', 'Current'],
  'pc.upgrade': ['Passer à {plan}', 'Upgrade to {plan}'],
  'pc.downgrade': ['Rétrograder vers {plan}', 'Downgrade to {plan}'],
  'pc.switch': ['Choisir {plan}', 'Switch to {plan}'],
  'pc.toYear': ['Passer en facturation annuelle', 'Switch to yearly billing'],
  'pc.toMonth': ['Passer en facturation mensuelle', 'Switch to monthly billing'],
  'pc.dueToday': ['À payer aujourd’hui', 'Due today'],
  'pc.from': ['À partir du {date}', 'From {date}'],
  'pc.next': ['Prochain prélèvement', 'Next charge'],
  'pc.noQuote': ['Le montant exact s’affiche à la confirmation.', 'The exact amount is shown at confirmation.'],
  'pc.seats': ['{count} sièges', '{count} seats'],
  'pc.seat': ['{count} siège', '{count} seat'],
  'pc.seatsLabel': ['Sièges', 'Seats'],
  'pc.yourPlan': ['Votre offre', 'Your plan'],
  'pc.billed.month': ['facturée au mois', 'billed monthly'],
  'pc.billed.year': ['facturée à l’année', 'billed yearly'],
  'pc.benefits': ['Ce que comprend', 'What you get with'],
  'pc.yes': ['Inclus', 'Included'],
  'pc.no': ['Non inclus', 'Not included'],
  'pc.show': ['Offre affichée', 'Plan shown'],
  'pc.done': ['C’est fait : vous êtes sur {plan}.', 'Done: you’re now on {plan}.'],
  'pc.readonly': ['Vous pouvez consulter les offres, pas en changer ici.', 'You can see the plans here but not change them.'],
}
