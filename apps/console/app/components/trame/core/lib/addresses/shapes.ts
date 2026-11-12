import { z } from 'zod'
import { copy, data } from '@/components/trame/core/define.ts'
import { Address } from '@/components/trame/core/records.ts'

export const SavedAddress = Address.extend({
  id: data(z.string(), 'the address’s id in the tool that answers it'),
  label: copy('the customer’s own name for it ("Home", "Office")').optional(),
  defaultShipping: z.boolean().optional().describe('the address delivery uses unless the customer chooses another'),
  defaultBilling: z.boolean().optional().describe('the address invoices go to'),
  instructions: copy('a delivery note the customer wrote ("Code 4821, 2nd floor")').optional(),
})
export type SavedAddressValue = z.infer<typeof SavedAddress>
