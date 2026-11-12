import { z } from 'zod'
import { copy, design } from '@/components/trame/core/define.ts'

const Figure = {
  value: z.number().describe('the number itself; written in full in the server HTML, it counts up once on reveal'),
  prefix: copy('written before the number ("$")').optional(),
  suffix: copy('written after the number ("%", "h")').optional(),
  decimals: z.number().int().min(0).max(2).optional().describe('decimal places shown; 0 by default'),
}

const Tone = z.enum(['neutral', 'success', 'warning', 'info']).describe('the status colour: success, warning, info or neutral (by default)')

export const MiniFloat = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('figure').describe('the card’s kind: a figure'), label: copy('what the figure measures ("Paid this week")'), ...Figure, delta: copy('its change, as the merchant states it ("+18%")').optional() }),
  z.object({ kind: z.literal('message'), name: copy('who writes ("Dana, customer")'), text: copy('the message, short') }),
  z.object({ kind: z.literal('notice'), title: copy('what happened ("Invoice paid")'), text: copy('one line under it').optional(), tone: Tone.optional() }),
])
export type MiniFloatValue = z.infer<typeof MiniFloat>

const base = {
  title: copy('the window’s title, as in the product ("Revenue", "Inbox")'),
  floats: z.array(MiniFloat).max(2).optional().describe('one or two cards floating over the window’s edges; a third is never shown'),
}

const ChartView = z.object({
  kind: z.literal('chart').describe('the window’s kind: a chart'),
  ...base,
  label: copy('what the headline figure measures ("Revenue, last 30 days")'),
  ...Figure,
  delta: copy('its change, as the merchant states it ("+12% vs. last month")').optional(),
  points: z.array(z.number()).min(2).max(24).describe('the line’s values, oldest first (2 to 24)'),
  axis: z.array(copy()).max(6).optional().describe('labels under the line, spread evenly ("Mon", "Tue"…), six at most'),
})
const MetricsView = z.object({
  kind: z.literal('metrics'),
  ...base,
  items: z
    .array(
      z.object({
        label: copy('what it measures ("Jobs booked")'),
        ...Figure,
        delta: copy('its change ("+8%")').optional(),
        trend: z.enum(['up', 'down']).optional().describe('the delta’s direction, shown as an arrow'),
        points: z.array(z.number()).min(2).max(16).optional().describe('a small line under the figure'),
      }),
    )
    .min(1)
    .max(4)
    .describe('1 to 4 figures; a fifth is never shown'),
})
const ChatView = z.object({
  kind: z.literal('chat'),
  ...base,
  messages: z
    .array(z.object({ from: z.enum(['customer', 'team']).describe('the customer (start side) or the merchant’s team (end side, brand colour)'), name: copy('who writes').optional(), text: copy('the message') }))
    .min(1)
    .max(5)
    .describe('1 to 5 messages, oldest first'),
})
const ListView = z.object({
  kind: z.literal('list'),
  ...base,
  rows: z
    .array(z.object({ label: copy('the row ("Kitchen deep clean")'), meta: copy('one detail under it ("Tue 9:00 · Dana R.")').optional(), status: copy('its status ("Confirmed")'), tone: Tone.optional() }))
    .min(1)
    .max(6)
    .describe('1 to 6 rows; a seventh is never shown'),
})
const BoardView = z.object({
  kind: z.literal('board'),
  ...base,
  columns: z
    .array(
      z.object({
        label: copy('the column ("Tue 14", "To schedule")'),
        cards: z
          .array(z.object({ label: copy('the card ("Dana · Kitchen")'), meta: copy('one detail ("9:00 – 12:00")').optional(), tone: Tone.optional() }))
          .max(4)
          .describe('0 to 4 cards; an empty column shows an empty slot'),
      }),
    )
    .min(1)
    .max(3)
    .describe('1 to 3 columns of cards side by side: a week’s days, the stages of a job'),
})
const TogglesView = z.object({
  kind: z.literal('toggles'),
  ...base,
  rows: z
    .array(z.object({ label: copy('the setting ("Day-before reminder")'), meta: copy('one line under it').optional(), on: z.boolean().describe('whether its switch is on') }))
    .min(1)
    .max(6)
    .describe('1 to 6 settings, each with its switch'),
})

export const CodeView = z.object({
  kind: z.literal('code'),
  ...base,
  title: copy('the file’s name, on its tab ("charge.ts", "webhook.py")'),
  language: design('the language the lines are tinted for: js, ts, python, shell or json; another (or none) leaves them plain').optional(),
  lines: z.array(copy()).min(2).max(14).describe('2 to 14 lines of code, as written (indentation kept); every line is in the server HTML'),
  highlight: z.array(z.number().int().min(1).max(14)).max(14).optional().describe('the lines to mark, 1-based ("the line that matters")'),
})
export const CardView = z.object({
  kind: z.literal('card'),
  ...base,
  title: copy('the window’s title, as in the product ("Team cards", "Invoice #1042")'),
  variant: z
    .enum(['payment', 'invoice', 'profile', 'ticket'])
    .describe('the object drawn: a payment card (a generic chip, never a network’s logo), an invoice, a person’s profile or a support ticket'),
  fields: z
    .array(z.object({ label: copy('what the line is ("Card", "Billed to", "Plan")'), value: copy('its value, as the merchant writes it') }))
    .min(1)
    .max(5)
    .describe(
      '1 to 5 lines; the first is the card’s headline (a payment card’s masked number, "•••• 4821", the last four digits only and never a real card number; the client of an invoice; a person’s name; a ticket’s subject)',
    ),
  figure: z.object(Figure).optional().describe('one figure on the card, counting up once (a balance, an amount due, a lifetime value)'),
  tone: Tone.optional().describe('the status colour of the card: its edge, its dot'),
})

export const MiniUi = z.discriminatedUnion('kind', [ChartView, MetricsView, ChatView, ListView, BoardView, TogglesView, CodeView, CardView])
export type MiniUiValue = z.infer<typeof MiniUi>

const Key = z
  .string()
  .regex(/^(figure|delta|point|float-[01]|(item|delta|message|row|status|column|card|switch)-\d)$/)
  .meta({ nature: 'design', description: 'an element of the mini-interface, by key: figure, delta, point, item-N, delta-N, message-N, row-N, status-N, column-N, card-N, switch-N, float-0, float-1' })

export const MiniStep = z.object({
  act: z
    .enum(['point', 'press', 'drag', 'toggle'])
    .describe('point: goes to the element; press: clicks it; drag: picks it up where `from` is and carries it to its place; toggle: flips its switch to its final state'),
  target: Key,
  from: Key.optional().describe('drag only: where the element starts (a column: the same height in that column; any other element: its place)'),
  reveals: Key.optional().describe('press or toggle: an element that appears once pressed (a floating card, a status, a figure)'),
})
export type MiniStepValue = z.infer<typeof MiniStep>

const script = z
  .array(MiniStep)
  .min(1)
  .max(3)
  .optional()
  .describe('the pointer’s script, played once when the view is shown (1 to 3 steps, under 5 seconds): it ends on the state the data describes')

export const MiniDemo = z.discriminatedUnion('kind', [
  ChartView.extend({ script }),
  MetricsView.extend({ script }),
  ChatView.extend({ script }),
  ListView.extend({ script }),
  BoardView.extend({ script }),
  TogglesView.extend({ script }),
])
export type MiniDemoValue = z.infer<typeof MiniDemo>
