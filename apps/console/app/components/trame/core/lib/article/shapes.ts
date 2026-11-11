import { z } from 'zod'
import { copy, design, media } from '@/components/trame/core/define.ts'

export const Run = z.object({
  text: copy('a piece of the sentence, as the author wrote it').describe('the item’s text'),
  href: design('where the words lead: a path inside the site (/livraison), an http(s) address, mailto: or tel:').optional(),
  strong: z.boolean().describe('true: these words are bold').optional(),
  em: z.boolean().describe('true: these words are in italic').optional(),
  code: z.boolean().describe('true: these words are code, in a monospace face').optional(),
})
export type RunValue = z.infer<typeof Run>
export const rich = (description: string) => z.union([copy(description), z.array(Run).min(1)]).describe(description)
export type RichValue = string | RunValue[]
export const ListItem = z.union([rich('one item'), z.object({ text: rich('one item'), children: z.array(rich('a nested item')).min(1).describe('the items nested under this one, one level only') })])
export type ListItemValue = z.infer<typeof ListItem>

export const Block = z.discriminatedUnion('type', [
  z.object({ type: z.literal('paragraph').describe('the kind of body block: a paragraph'), text: rich('a paragraph of the article') }),
  z.object({ type: z.literal('heading'), text: copy('a heading inside the article; it feeds the table of contents'), level: z.union([z.literal(2), z.literal(3), z.literal(4)]).describe('the heading’s level, 2 to 4; 2 by default').optional() }),
  z.object({ type: z.literal('quote'), text: rich('a quotation or a pull quote, as the author wrote it'), cite: copy('who said it, if it is a quotation').optional() }),
  z.object({
    type: z.literal('image'),
    src: media(),
    alt: copy('what the picture shows; leave empty when it only decorates').optional(),
    caption: copy('the caption printed under the picture').optional(),
    wide: z.boolean().describe('true: the picture runs wider than the text column').optional(),
  }),
  z.object({ type: z.literal('list'), items: z.array(ListItem).describe('the list’s items, in order'), ordered: z.boolean().describe('true: a numbered list; otherwise bulleted').optional() }),
  z.object({
    type: z.literal('facts'),
    title: copy('what the table is about ("In figures", "Technical sheet")').optional(),
    rows: z.array(z.object({ label: copy('the property'), value: copy('its value, as the author states it') })).describe('the table’s rows, each a property and its value'),
  }),
  z.object({
    type: z.literal('table'),
    caption: copy('what the table shows, printed above it ("Delivery costs and times")').optional(),
    head: z.array(copy('a column’s heading ("Destination", "Fees", "Lead time")')).min(1),
    rows: z.array(z.array(copy('one cell, as the author wrote it; a row has as many cells as the head'))).min(1),
  }),
  z.object({ type: z.literal('note'), text: rich('a discreet aside beside the text: a caveat, a tip, a word on the page itself; not a quotation') }),
  z.object({
    type: z.literal('step'),
    title: copy('the step’s name'),
    text: rich('one or two sentences'),
    src: media().optional(),
    alt: copy('what the picture shows').optional(),
  }),
])
export type BlockValue = z.infer<typeof Block>
