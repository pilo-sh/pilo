import { z } from 'zod'
import { Link, Picture, copy, media } from '@/components/trame/core/define.ts'
import { Product } from '@/components/trame/core/records.ts'

export const OverviewProduct = Product.extend({
  images: z
    .array(z.union([media(), Picture]))
    .optional()
    .describe('its pictures: an address, or an address with what that picture shows (its own alt)'),
  description: copy('the product’s presentation, in the merchant’s words').optional(),
  facts: z.array(z.object({ label: copy('"Material"'), value: copy('"Full-grain leather"') })).describe('the product’s key facts, each a property and its value, e.g. "Material": "Full-grain leather"').optional(),
  variants: z
    .array(
      z.object({
        id: z.union([z.string(), z.number()]).describe('the variant’s id, sent with cart.add'),
        options: z.record(z.string(), copy('the value chosen on that option')).describe('the value of each option for this variant, by option name, e.g. { "Colour": "Navy" }'),
        price: z.number().int().optional().describe('its own price in cents, when it differs'),
        available: z.boolean().describe('false: the variant is sold out').optional(),
        stock: z.number().int().describe('the variant’s real stock, when the merchant shows it').optional(),
      }),
    ).describe('every combination of options the product comes in, with its own price and stock')
    .optional(),
})
export type OverviewProductRecord = z.infer<typeof OverviewProduct>

export const Breadcrumb = z
  .array(Link)
  .optional()
  .describe('the path to the product, from the home page; its last item is the product itself, shown as the current page')
