import { z } from 'zod'
import { copy, design } from '@/components/trame/core/define.ts'

const cents = z.number().int().describe('an amount in cents')

export const Tier = z.object({
  id: design('the tier’s identifier, posted with its quantity'),
  name: copy('the tier’s name ("Full price")'),
  price: cents,
  description: copy('who it is for or what it includes').optional(),
  includes: z.array(copy('one thing the tier includes')).max(5).optional(),
  zone: design('the id of the plan zone this tier gives access to (variant seated)').optional(),
  soldOut: z.boolean().optional().describe('the tier has no places left, as the organiser says'),
  left: z.number().int().min(0).optional().describe('places left, only when the organiser chooses to show it'),
  min: z.number().int().min(1).max(20).optional().describe('the fewest a visitor may take of this tier (a group rate), when the organiser sets one'),
  max: z.number().int().min(1).max(20).optional().describe('the most a visitor may take of this tier'),
})
export type TierRecord = z.infer<typeof Tier>

export interface TicketOptions { eyebrow?: string; fees?: string; submitLabel?: string }
