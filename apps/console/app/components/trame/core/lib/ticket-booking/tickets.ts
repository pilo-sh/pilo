import type { TierRecord } from './shapes.ts'

export const COUNT_LABELS = {
  'tickets.count': ['{count} places', '{count} tickets'],
  'tickets.one': ['1 place', '1 ticket'],
  'tickets.none': ['Aucune place pour cette zone', 'No tickets for this zone'],
} as const

export const LABELS = {
  'tickets.soldOut': ['Complet', 'Sold out'],
  'tickets.left': ['Plus que {count} places', '{count} left'],
  'tickets.more': ['Ajouter une place {name}', 'Add a {name} ticket'],
  'tickets.less': ['Retirer une place {name}', 'Remove a {name} ticket'],
  'tickets.book': ['Réserver', 'Book'],
  'tickets.zone': ['Choisissez une zone', 'Choose a zone'],
  'tickets.plan': ['Plan de la salle', 'Venue plan'],
  'tickets.from': ['dès {price}', 'from {price}'],
  'tickets.zoneFull': ['complet', 'sold out'],
} as const

export const maxOf = (x: Pick<TierRecord, 'max' | 'left'>) => Math.min(x.max ?? 10, x.left ?? 20)

export const stepQty = (x: Pick<TierRecord, 'min' | 'max' | 'left'>, current: number, d: number) => {
  const min = x.min ?? 1
  const next = current + d
  return next <= 0 || (d < 0 && next < min) ? 0 : Math.min(maxOf(x), Math.max(min, next))
}
