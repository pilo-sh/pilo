import { z } from 'zod'
import { copy, media } from '@/components/trame/core/define.ts'
import { CardView, CodeView, MiniUi } from './shapes.ts'

export const Mark = z.object({
  name: copy('the tool, service or brand, as the merchant names it ("Calendar", "Payments"); written as text for screen readers'),
  logo: media('its mark: the merchant’s own file or a service’s mark the host supplies, never bundled; without one, a neutral glyph with the name’s initial').optional(),
})
export type MarkValue = z.infer<typeof Mark>

const HubView = z.object({
  kind: z.literal('hub').describe('the drawing’s kind: a hub, the centre wired to the tools around it'),
  centre: Mark.describe('the mark at the centre: the merchant’s own'),
  satellites: z.array(Mark).min(3).max(8).describe('3 to 8 tools wired to the centre, on both sides; a phone shows the first 4'),
})
const OrbitView = z.object({
  kind: z.literal('orbit').describe('the drawing’s kind: concentric half rings carrying marks around the centre'),
  centre: Mark.describe('the mark at the centre, at the foot of the rings: the merchant’s own'),
  rings: z
    .array(z.array(Mark).min(1).max(3).describe('the marks on one ring, 1 to 3'))
    .min(2)
    .max(3)
    .describe('2 or 3 rings, the innermost first'),
})
const BranchView = z.object({
  kind: z.literal('branch').describe('the drawing’s kind: a root mark branching to two or three marks, then to what they make'),
  root: Mark.describe('the mark at the top: the merchant’s own'),
  children: z.array(Mark).min(2).max(3).describe('2 or 3 marks the root branches to'),
  leaf: z
    .discriminatedUnion('kind', [
      CodeView.extend({ kind: z.literal('code').describe('the leaf’s kind: a code window or an object card (card)') }),
      CardView.extend({ kind: z.literal('card') }),
    ])
    .optional()
    .describe('what the branches lead to: a code window or an object card, cropped by the tile’s foot'),
})
const WordmarkView = z.object({
  kind: z.literal('wordmark').describe('the drawing’s kind: the merchant’s mark and name as a specimen, large and faded, then small and sharp'),
  name: copy('the merchant’s name, as its brand writes it ("Atelier Nord")'),
  logo: media('the merchant’s mark file; without one, its initial in the brand colour').optional(),
})
const PromptView = z.object({
  kind: z.literal('prompt').describe('the surface’s kind: an assistant’s prompt field, drawn (not a working field)'),
  placeholder: copy('the words in the field ("Ask anything about your orders")'),
  chip: copy('the model or tool picked, on a chip under the field ("Fast mode")').optional(),
  suggestions: z.array(copy()).max(3).optional().describe('up to 3 suggested requests under the field ("Summarise this week")'),
})
const ProgressView = z.object({
  kind: z.literal('progress').describe('the surface’s kind: the steps of a run, each done, running or waiting'),
  title: copy('what the run does, above the steps ("Preparing your report")').optional(),
  steps: z
    .array(
      z.object({
        label: copy('the step ("Reading 5 pages")'),
        state: z.enum(['done', 'running', 'waiting']).describe('done (ticked), running (the current one) or waiting (dimmed); said in words too'),
      }),
    )
    .min(2)
    .max(6)
    .describe('2 to 6 steps, in order'),
})
const WaveView = z.object({
  kind: z.literal('wave').describe('the surface’s kind: a voice level drawn still, a stop button, a status line'),
  label: copy('the status under the level ("Listening…")'),
  time: copy('the time shown above the level, as the merchant writes it ("00:12")').optional(),
  levels: z
    .array(z.number().min(0).max(1))
    .min(8)
    .max(64)
    .optional()
    .describe('the bars’ heights, 0 to 1, start to end; a gentle even shape by default'),
})

export const MiniDiagram = z.discriminatedUnion('kind', [HubView, OrbitView, BranchView, WordmarkView, PromptView, ProgressView, WaveView])
export type MiniDiagramValue = z.infer<typeof MiniDiagram>
export const BentoView = z.discriminatedUnion('kind', [...MiniUi.options, ...MiniDiagram.options])
export type BentoViewValue = z.infer<typeof BentoView>
