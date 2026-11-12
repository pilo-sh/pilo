import { z } from 'zod'
import { action, copy, data, design } from '@/components/trame/core/define.ts'

const rate = (description: string) => data(z.number().nonnegative(), description)

export const Model = z.object({
  base: rate('a fixed amount in cents, whatever the inputs (the subscription, the minimum)').optional(),
  lines: z
    .array(
      z.object({
        input: design('the key of the input that gives the units of this line'),
        label: copy('what the line charges for ("Additional users")'),
        rate: rate('cents per unit beyond the included units; a switch counts as one unit when on').optional(),
        includedUnits: data(z.number().nonnegative(), 'units included before the rate applies').optional(),
        bands: z
          .array(
            z.object({
              upTo: data(z.number().positive().nullable(), 'the last unit of the band; null for the open last band'),
              rate: rate('cents per unit inside the band'),
              label: copy('the merchant’s name for the band ("Growth")').optional(),
            }),
          ).describe('graduated bands instead of a single rate, in order')
          .optional(),
      }),
    )
    .min(1).describe('what the price is made of: one line per input that counts'),
})

export const Input = z.object({
  key: design('the input’s key, the one the model’s lines refer to'),
  label: copy('what the visitor sets ("Users")'),
  kind: z.enum(['slider', 'stepper', 'switch', 'choice']).describe('slider: a range; stepper: a count; switch: on or off; choice: one of the options'),
  min: data(z.number(), 'the lowest value').optional(),
  max: data(z.number(), 'the highest value').optional(),
  step: data(z.number().positive(), 'the step between values').optional(),
  default: data(z.number(), 'the value shown first, and used by the server render'),
  unit: copy('what the value counts ("orders / month")').optional(),
  hint: copy('one line helping to answer').optional(),
  quoteFrom: data(z.number(), 'from this value the merchant quotes by hand: no total is shown').optional(),
  options: z
    .array(z.object({ label: copy('the choice’s words ("500")'), value: data(z.number(), 'the units this choice stands for') })).describe('the choices, for kind choice')
    .optional(),
})

export const Action = z.object({
  label: copy('what happens ("Start with this plan")'),
  action: action(),
  record: data(z.record(z.string(), z.unknown()), 'the record the action opens, if any; the chosen values are added to it').optional(),
})

export type ModelValue = z.infer<typeof Model>
export type InputValue = z.infer<typeof Input>
export type ActionValue = z.infer<typeof Action>
