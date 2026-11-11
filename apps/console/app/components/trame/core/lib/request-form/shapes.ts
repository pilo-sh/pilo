import { z } from 'zod'
import { copy, design } from '@/components/trame/core/define.ts'

export const FormField = z.object({
  name: design('the field’s name as the page action receives it ("email", "company", "message")'),
  label: copy('what the field asks ("Email address")'),
  type: z.enum(['email', 'text', 'tel', 'textarea', 'select']).describe('the kind of field; text by default').optional(),
  placeholder: copy('an example of the answer, not an instruction').optional(),
  required: z.boolean().describe('true: the form is not sent without it').optional(),
  choices: z.array(copy('one choice of a select, as the merchant words it')).max(8).optional(),
})
export type FormFieldValue = z.infer<typeof FormField>
