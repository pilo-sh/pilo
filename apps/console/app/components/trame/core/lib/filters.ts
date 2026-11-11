import { z } from 'zod'
import { action, copy, data, design } from '../define.ts'

const Value = z.object({
  value: data(z.string(), 'the value sent in the address ("black", "42")'),
  label: copy('what the visitor reads ("Black", "42")'),
  count: z.number().int().min(0).optional().describe('how many products the value gives, from the tool: never computed here. 0 disables the value'),
  selected: z.boolean().optional().describe('the value is in the address now'),
  color: design('a CSS colour for a swatch ("navy", "oklch(…)"); with `kind` swatch').optional(),
})

export const Facet = z.object({
  key: data(z.string(), 'the parameter of the address ("colour", "size")'),
  label: copy('the group’s title ("Colour")'),
  kind: z
    .enum(['list', 'swatch', 'chips', 'range'])
    .optional()
    .describe('list: checkboxes with counts; swatch: colour dots; chips: short values in a grid (sizes); range: a minimum and a maximum'),
  values: z.array(Value).optional().describe('the values (not for a range)'),
  range: z
    .object({
      min: z.number().describe('the lowest value in the catalogue'),
      max: z.number().describe('the highest value in the catalogue'),
      from: z.number().optional().describe('the minimum now in the address'),
      to: z.number().optional().describe('the maximum now in the address'),
      unit: copy('the unit written after the numbers ("€")').optional(),
    }).describe('the bounds, for kind range')
    .optional(),
  open: z.boolean().optional().describe('the group starts open in the column and the drawer; true by default'),
})
export type FacetRecord = z.infer<typeof Facet>

export const SortOption = z.object({ value: design('a sort key the backend knows'), label: copy('("Price, low to high")') })

export const Pagination = z.object({
  total: z.number().int().describe('the real number of products matching, all pages together'),
  page: z.number().int().min(1).describe('the page shown, from 1'),
  pageSize: z.number().int().min(1).describe('how many products a page holds'),
  mode: z.enum(['more', 'pages']).describe('"more": a link to the next page and a progress line; "pages": numbered links'),
  action: action('the page action that leads to a page of the list; it receives { page }'),
  unit: copy('what is counted ("products")').optional(),
})
export type PaginationValue = z.infer<typeof Pagination>
