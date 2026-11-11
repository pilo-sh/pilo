import type { OrderLineRecord } from '../records.ts'

export const lineOf = (l: OrderLineRecord) =>
  'product' in l
    ? { id: l.id as string | number | undefined, productId: l.product.id as string | number | undefined, name: l.product.name, variant: l.variant, note: l.note, image: l.product.image, alt: l.product.alt, quantity: l.quantity, unitPrice: l.unitPrice as number | undefined, total: l.unitPrice * l.quantity }
    : { id: l.id, productId: undefined, name: l.name, variant: l.variant, note: undefined as string | undefined, image: l.image, alt: l.alt, quantity: l.quantity, unitPrice: undefined, total: l.total }
export type LineView = ReturnType<typeof lineOf>
