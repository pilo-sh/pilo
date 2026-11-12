import { z } from 'zod'
import { action, copy, data } from '@/components/trame/core/define.ts'

export const OnboardingStep = z.object({
  id: z.union([z.string(), z.number()]).describe('the step’s id'),
  title: copy('the step, as a short phrase ("Connect your domain")'),
  description: copy('one line on what it is for').optional(),
  action: action('the page where the step is done').optional(),
  actionLabel: copy('the button on the current step ("Start")').optional(),
  record: data(z.record(z.string(), z.unknown()), 'the record the action opens, if any').optional(),
  preview: z.object({ title: copy('the preview heading'), text: copy('what the user will configure or see'), details: z.array(copy()).describe('a few short points under the preview’s text').optional() }).describe('a preview of what the step sets up, shown beside the list').optional(),
  at: copy('when it was done, as the app writes it ("2 days ago", "4 Oct.")').optional(),
})
export type OnboardingStepRecord = z.infer<typeof OnboardingStep>

export const StepState = z.enum(['done', 'current', 'todo'])
