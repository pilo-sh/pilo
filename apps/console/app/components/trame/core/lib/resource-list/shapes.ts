import { z } from 'zod'
import { action, copy, data, design } from '@/components/trame/core/define.ts'

export const Tone = z.enum(['neutral', 'info', 'success', 'warning', 'danger'])

export const Step = z.object({
  label: copy('the link’s words, e.g. "Unpaid"'),
  count: data(z.number().int(), 'how many records it holds, as the host counted them').optional(),
  active: z.boolean().describe('true: this is the one shown now').optional(),
  action: action('the page action that shows it'),
  record: data(z.record(z.string(), z.unknown()), 'what the action needs (the filter’s value)').optional(),
})

export const Column = z.object({
  key: design('the row key to read'),
  label: copy('the column’s name'),
  type: z
    .enum(['text', 'id', 'money', 'number', 'date', 'status', 'person', 'image', 'boolean'])
    .optional()
    .describe('how a cell reads; without it, from the first values: number, date (ISO), boolean, status (a value of statuses), person ({ name }), else text; money only when said'),
  sortable: z.boolean().describe('true: the column’s heading sorts the list').optional(),
  priority: z
    .number()
    .int()
    .min(1)
    .max(3)
    .optional()
    .describe('1: always visible, 2: from 640 px, 3: from 1024 px; below, it folds under the first cell'),
})

export const Status = z.object({ value: design('the value a row stores'), label: copy('the status in words, e.g. "Paid"'), tone: Tone.describe('the status colour').optional() })

export const Search = z.object({
  placeholder: copy('what the search field says ("Search for an order")'),
  value: copy('the current query, as the address carries it').optional(),
  action: action('the page the form sends the query to (?q=)'),
})

export const Sort = z.object({ key: design('the column sorted now').optional(), dir: z.enum(['asc', 'desc']).describe('the sort direction: ascending or descending').optional(), action: action('the page action; the record carries sort and dir') })

export const Page = z.object({
  number: z.number().int().min(1).describe('the page shown, from 1'),
  size: z.number().int().min(1).describe('how many rows a page holds'),
  action: action('the page action; the record carries page'),
})

export const BulkAction = z.object({
  label: copy('the action’s words, e.g. "Archive"'),
  action: action('the page action: through a host that runs actions it receives `{ ids }`; else a link whose record carries ids (comma separated)'),
  destructive: z.boolean().describe('true: it deletes or cannot be undone, and looks it').optional(),
  confirm: copy('the question asked before it runs, saying it cannot be undone').optional(),
})

export const RowAction = z.object({
  label: copy('"Duplicate", "Archive"'),
  action: action('the page action: through a host that runs actions it receives `{ id, ids: [id] }`; else a link whose record carries id'),
  destructive: z.boolean().describe('true: it deletes or cannot be undone, and looks it').optional(),
  confirm: copy('the question asked before it runs, saying it cannot be undone').optional(),
})

export type ToneValue = z.infer<typeof Tone>
export type StepValue = z.infer<typeof Step>
export type ColumnValue = z.infer<typeof Column>
export type StatusValue = z.infer<typeof Status>
export type SearchValue = z.infer<typeof Search>
export type SortValue = z.infer<typeof Sort>
export type PageValue = z.infer<typeof Page>
export type BulkActionValue = z.infer<typeof BulkAction>
export type RowActionValue = z.infer<typeof RowAction>
