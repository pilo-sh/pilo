import { z } from 'zod'
import type { ActionKind } from './kinds.ts'

export type Nature = 'copy' | 'media' | 'action' | 'design' | 'data'
const withNature = <T extends z.ZodType>(schema: T, nature: Nature, description?: string) =>
  schema.meta({ nature, ...(description ? { description } : {}) })

export const copy = (description?: string) => withNature(z.string(), 'copy', description)
export const media = (description = 'a picture: a root-relative path (/media/…) or an absolute URL') => withNature(z.string(), 'media', description)
export const action = (description = 'a named action of the page', kind?: ActionKind) =>
  z.string().meta({ nature: 'action', description, ...(kind ? { kind } : {}) })
export const design = (description?: string) => withNature(z.string(), 'design', description)
export const data = <T extends z.ZodType>(schema: T, description?: string) => withNature(schema, 'data', description)

export const natureOf = (schema: z.ZodType): Nature | undefined =>
  (z.globalRegistry.get(schema) as { nature?: Nature } | undefined)?.nature

export const kindOf = (schema: z.ZodType): ActionKind | undefined =>
  (z.globalRegistry.get(schema) as { kind?: ActionKind } | undefined)?.kind

export function actionsOf(schema: z.ZodType, at = ''): { path: string; kind?: ActionKind }[] {
  if (natureOf(schema) === 'action') return [{ path: at, ...(kindOf(schema) ? { kind: kindOf(schema) } : {}) }]
  const def = (schema as unknown as { _zod: { def: Record<string, unknown> } })._zod.def
  switch (def.type) {
    case 'object':
      return Object.entries(def.shape as Record<string, z.ZodType>).flatMap(([k, v]) => actionsOf(v, at ? `${at}.${k}` : k))
    case 'optional': case 'nullable': case 'default': case 'readonly': case 'nonoptional': case 'catch':
      return actionsOf(def.innerType as z.ZodType, at)
    case 'array':
      return actionsOf(def.element as z.ZodType, `${at}[]`)
    case 'union':
      return [...new Map((def.options as z.ZodType[]).flatMap((o) => actionsOf(o, at)).map((a) => [a.path, a])).values()]
    case 'record':
      return actionsOf(def.valueType as z.ZodType, `${at}{}`)
    case 'pipe':
      return actionsOf(def.in as z.ZodType, at)
    default:
      return []
  }
}

export function pathsOf(schema: z.ZodType, nature: Nature, at = ''): string[] {
  if (natureOf(schema) === nature) return [at]
  const def = (schema as unknown as { _zod: { def: Record<string, unknown> } })._zod.def
  switch (def.type) {
    case 'object':
      return Object.entries(def.shape as Record<string, z.ZodType>).flatMap(([k, v]) => pathsOf(v, nature, at ? `${at}.${k}` : k))
    case 'optional': case 'nullable': case 'default': case 'readonly': case 'nonoptional': case 'catch':
      return pathsOf(def.innerType as z.ZodType, nature, at)
    case 'array':
      return pathsOf(def.element as z.ZodType, nature, `${at}[]`)
    case 'union':
      return [...new Set((def.options as z.ZodType[]).flatMap((o) => pathsOf(o, nature, at)))]
    case 'record':
      return pathsOf(def.valueType as z.ZodType, nature, `${at}{}`)
    case 'pipe':
      return pathsOf(def.in as z.ZodType, nature, at)
    default:
      return []
  }
}

export const BUILT_IN_MOODS = ['inverse', 'brand', 'warm', 'tint'] as const
export const SCHEME_NAME = /^[a-z][a-z0-9-]*$/
export const Mood = z
  .union([
    z.enum(BUILT_IN_MOODS).describe('a built-in band: inverse (a dark band), brand (the brand’s colour), warm (the accent’s palest steps) or tint (the brand’s palest steps)'),
    z.string().regex(SCHEME_NAME).meta({ nature: 'design', description: 'a scheme the theme declares, e.g. "strong" or "alt"; a name the theme does not define renders as the page' }),
  ])
  .describe('a band of the page that redefines the theme surfaces inside it')
export type MoodName = z.infer<typeof Mood>
export const Link = z.object({
  label: copy('the link’s words, e.g. "See the collection"'),
  action: action().optional(),
  record: data(z.record(z.string(), z.unknown()), 'the record the action applies to, passed to the host with it, if any').optional(),
  url: design('an address outside the app').optional(),
})
export type LinkValue = z.infer<typeof Link>
export const Picture = z.object({ src: media(), alt: copy('what the picture shows, when the words do not say it').optional() })
export type PictureValue = z.infer<typeof Picture>

export type Motion = 'none' | 'micro' | 'reveal' | 'expressive'
export type { Category, Subgroup } from './categories.ts'
export { CATEGORIES } from './categories.ts'
export type Bleed = 'overlay' | 'fullbleed' | 'backdrop'

export interface BlockMeta<P extends z.ZodObject = z.ZodObject> {
  id: string
  category: import('./categories.ts').Category
  subgroup?: import('./categories.ts').Subgroup
  group: string
  when: string
  pages: string[]
  data: string[]
  motion: Motion
  loop?: true
  bleed?: Bleed
  frame?: true
  ingredients: string[]
  since: string
  props: P
}

export const defineBlock = <P extends z.ZodObject>(meta: BlockMeta<P>) => meta
