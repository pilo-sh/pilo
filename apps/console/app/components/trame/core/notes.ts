import { z } from 'zod'
import { copy, data } from './define.ts'

export const ProductNotes = z
  .array(z.object({
    product: data(z.union([z.string(), z.number()]), 'the id of a product of the list'),
    text: copy('one line by the merchant about this product ("Our best seller since 2019")'),
  }))
  .optional()
  .describe('the merchant’s own line per product, written in the page')
export type ProductNote = NonNullable<z.infer<typeof ProductNotes>>[number]
