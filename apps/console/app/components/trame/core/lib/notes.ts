import type { ProductNote } from '../notes.ts'

export function noteFor(notes: readonly ProductNote[] | undefined, product: string | number): string | null {
  const key = String(product)
  return notes?.find((n) => String(n.product) === key)?.text ?? null
}
