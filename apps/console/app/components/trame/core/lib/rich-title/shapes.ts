import { z } from 'zod'
import { copy, media } from '@/components/trame/core/define.ts'

export const TitlePicture = z.object({
  src: media(),
  alt: copy('what the small picture shows, a few words read inside the title ("a desk covered in sketches")'),
})

export const TitleSegment = z.union([
  z.object({ text: copy('plain words of the title') }),
  z.object({ em: copy('one to three words set in italic: where the voice leans') }),
  z.object({ pill: copy('one or two words in a soft pill: a tag inside the sentence ("weekly", "beta")') }),
  z.object({ mark: copy('a few words under a highlighter stroke: the promise') }),
  z.object({ picture: TitlePicture.describe('a small picture set inside the sentence') }),
])
export type TitleSegmentValue = z.infer<typeof TitleSegment>

export const RichTitle = z.union([
  copy('the title as plain words'),
  z.array(TitleSegment).min(1).max(16).describe('the title as segments in reading order: words, italic words, pills, highlighted words and at most 3 small pictures'),
])
export type RichTitleValue = z.infer<typeof RichTitle>
