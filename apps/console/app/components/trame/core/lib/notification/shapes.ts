import { z } from 'zod'
import { action, copy, data, media } from '@/components/trame/core/define.ts'

const Kind = z.enum(['mention', 'order', 'message', 'payment', 'stock', 'system'])

export const NotificationItem = z.object({
  id: data(z.union([z.string(), z.number()]), 'the notification’s id in the tool that answers it'),
  text: copy('the sentence, as the app wrote it ("Nadia replied to your review")'),
  at: copy('when, as the app writes it ("09:12", "yesterday"): never computed here'),
  exact: copy('the full date, shown as the time’s title').optional(),
  day: copy('the group the panel lists it under ("Today", "Earlier")').optional(),
  actor: copy('who triggered it, when the text does not name them').optional(),
  avatar: media().optional(),
  about: copy('the record it concerns ("Order 2041"); the digest groups by it').optional(),
  kind: Kind.describe('what the notification is about; it picks the icon').optional(),
  unread: z.boolean().describe('true: the person has not read it yet').optional(),
  action: action('the page clicking it opens').optional(),
})
export type NotificationRecord = z.infer<typeof NotificationItem>
