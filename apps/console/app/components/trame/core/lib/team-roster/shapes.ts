import { z } from 'zod'
import { copy, data } from '@/components/trame/core/define.ts'
import { Person } from '@/components/trame/core/records.ts'

export const Member = Person.extend({
  id: data(z.union([z.string(), z.number()]), 'the member’s id'),
  email: data(z.email(), 'the member’s email address'),
  role: copy('the member’s role, e.g. "Admin"'),
  status: z.enum(['active', 'invited']).describe('active: a member; invited: waiting for an answer'),
  since: copy('join date or invitation date, supplied by the host').optional(),
  expires: copy('invitation expiry, supplied by the host').optional(),
})
export type TeamMember = z.infer<typeof Member>
