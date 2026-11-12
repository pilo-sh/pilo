import { z } from 'zod'
import { copy, data } from '@/components/trame/core/define.ts'
import { Order, Person, records } from '@/components/trame/core/records.ts'

export const TicketMessage = z.object({
  id: data(z.string(), 'the message’s id'),
  author: Person.describe('who wrote it'),
  at: copy('when it was written, as the host writes it'),
  body: copy('the message itself'),
  kind: z.enum(['customer', 'reply', 'internal']).describe('customer: from the customer; reply: the team’s answer; internal: a note the customer does not see'),
})

export const Ticket = z.object({
  id: data(z.string(), 'the ticket’s id'),
  subject: copy('what the ticket is about, in a line'),
  status: copy('its status in the host’s words, e.g. "Open"'),
  priority: copy('its priority in the host’s words, e.g. "High"'),
  openedAt: copy('when it was opened, as the host writes it'),
  requester: Person.extend({ email: copy('the customer’s email address').optional() }).describe('the customer who opened it'),
  assignee: Person.describe('the team member it is assigned to').optional(),
  messages: records(TicketMessage).describe('the conversation, oldest first'),
  orders: records(Order).describe('the customer’s orders, for context').optional(),
})

export const Macro = z.object({ id: data(z.string(), 'the saved reply’s id'), label: copy('the saved reply’s name, e.g. "Refund issued"'), body: copy('the text it puts in the reply') })

export type TicketValue = z.infer<typeof Ticket>
export type MacroValue = z.infer<typeof Macro>

export interface TicketOptions {
  canNote?: boolean
  footnote?: string
}
