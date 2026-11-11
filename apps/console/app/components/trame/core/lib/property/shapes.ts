import { z } from 'zod'
import { copy, data, media } from '@/components/trame/core/define.ts'

export const Property = z.object({
  id: data(z.union([z.string(), z.number()]), 'the property’s id in the tool that answers it'),
  title: copy('the ad’s title, as the agency wrote it'),
  kind: copy('what it is ("Flat", "Home"): also the filter chips').optional(),
  image: media().optional(),
  alt: copy('what the picture shows').optional(),
  price: z.number().int().describe('the asking price in cents, or the rent per month in cents'),
  surface: z.number().describe('living area in m²'),
  rooms: z.number().int().describe('number of main rooms'),
  bedrooms: z.number().int().describe('number of bedrooms').optional(),
  city: copy('the town the property is in'),
  district: copy('the district or the postcode, as the agency writes it').optional(),
  energy: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']).optional().describe('the energy class (DPE), only when the diagnosis exists'),
  tags: z.array(copy('a short feature ("Balcony", "Parking")')).optional(),
  badge: copy('a tag the agency set ("New", "Under offer")').optional(),
})
export type PropertyRecord = z.infer<typeof Property>

export interface PropertySort {
  key: string
  label: string
}
export interface PropertyOptions {
  rent?: boolean
}
