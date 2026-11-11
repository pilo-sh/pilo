import { z } from 'zod'
import { action, copy, data, design } from '@/components/trame/core/define.ts'

export const Tone = z.enum(['neutral', 'info', 'success', 'warning', 'danger'])

export const StatItem = z.object({
  label: copy('what the figure counts ("Paid orders")'),
  value: data(z.number().nullable(), 'the figure, counted by the server: cents for money, seconds for a duration, null when unknown'),
  format: z.enum(['number', 'money', 'percent', 'duration']).describe('how the figure reads: a number, money (cents), a percent or a duration (seconds)').optional(),
  unit: copy('the unit written after the figure ("GB", "orders")').optional(),
  delta: data(z.number(), 'the change the server gives, in percent and signed (+12.4, -3): never computed by the block').optional(),
  deltaTone: Tone.optional().describe('how the server reads that change: a rise in returns is not good news'),
  deltaLabel: copy('what the change compares to ("vs last month")').optional(),
  series: data(z.array(z.number()).max(30), 'the last points of the figure, oldest first, 30 at most').optional(),
  used: data(z.number(), 'a metered resource: what is used').optional(),
  limit: data(z.number(), 'a metered resource: what the plan allows').optional(),
  tone: Tone.optional().describe('the state the host reads in the figure; it colours the meter and the status'),
  status: copy('a short state or count ("6/6 goals", "Almost full")').optional(),
  icon: design('storage, users, api, mail, database, orders, revenue, stock, goal').optional(),
  open: action('where the figure leads: the list behind it').optional(),
})
export type StatItemValue = z.infer<typeof StatItem>
