import { z } from 'zod'
import { action, copy, data, media } from '@/components/trame/core/define.ts'

export const Space = z.object({
  id: data(z.union([z.string(), z.number()]), 'the space’s id in the tool that answers it'),
  name: copy('the workspace or organisation’s name'),
  address: copy('its short address or handle, as it is written ("atelier-lumiere")').optional(),
  role: copy('the person’s role in it, as the app names it ("Owner")'),
  plan: copy('its plan, as it is ("Team", "Free")').optional(),
  members: data(z.number().int().min(0), 'how many people belong to it').optional(),
  logo: media().optional(),
  current: z.boolean().optional().describe('the space the person is in now'),
  note: copy('a state the app wants said ("Invitation pending")').optional(),
})
export type SpaceValue = z.infer<typeof Space>

export const Entry = z.object({ label: copy('the action’s words'), text: copy('one line saying what it does').optional(), action: action() })
