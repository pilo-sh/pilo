import { z } from 'zod'
import { copy, data, media } from '@/components/trame/core/define.ts'
import { Person } from '@/components/trame/core/records.ts'

export const MediaAsset = z.object({
  id: data(z.union([z.string(), z.number()]), 'the asset’s id in the library'),
  name: copy('the file’s name ("leather-tote-04.jpg")'),
  kind: z.enum(['image', 'video', 'document', 'archive']).describe('what the file is: image, video, document or archive').optional(),
  src: media('the small preview the library serves').optional(),
  alt: copy('what the picture shows').optional(),
  path: copy('where it lives ("media/products/")').optional(),
  size: copy('its weight as the app writes it ("2.4 MB")').optional(),
  dimensions: copy('its pixel size ("2400 × 1600 px")').optional(),
  date: copy('the upload date as the app writes it').optional(),
  author: Person.describe('who added the file').optional(),
  uses: z.number().int().min(0).optional().describe('on how many pages the app shows it'),
})

export type MediaAssetValue = z.infer<typeof MediaAsset>

export type MediaFolder = { id: string | number; name: string; count?: number; action: string }
export type MediaKind = { value: string; label: string; count?: number }
