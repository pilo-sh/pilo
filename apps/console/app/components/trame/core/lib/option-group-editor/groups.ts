export type Choice = 'single' | 'multi'
export interface OptionState { key: string; id?: string | number; name: string; price: string; available: boolean }
export interface GroupState {
  key: string
  id?: string | number
  name: string
  choice: Choice
  required: boolean
  min: string
  max: string
  active: boolean
  options: OptionState[]
}
interface SavedOption { id?: string | number; name: string; price?: number; available?: boolean }
interface SavedGroup { id?: string | number; name: string; choice: Choice; required?: boolean; min?: number; max?: number; active?: boolean; options: readonly SavedOption[] }

export const MAX_GROUPS = 20
export const MAX_OPTIONS = 30

export const toMajor = (cents?: number) => (cents ? (cents / 100).toFixed(2) : '0')
export function toCents(typed: unknown): number {
  const n = Number(String(typed ?? '').trim().replace(',', '.'))
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

export const optionState = (o: SavedOption, key: string): OptionState => ({ key, id: o.id, name: o.name, price: toMajor(o.price), available: o.available !== false })
export const blankOption = (key: string): OptionState => ({ key, name: '', price: '0', available: true })

export function groupsState(groups: readonly SavedGroup[]): GroupState[] {
  return groups.map((g, i) => ({
    key: `g${i}`,
    id: g.id,
    name: g.name,
    choice: g.choice,
    required: !!g.required,
    min: String(g.min ?? 1),
    max: g.max != null ? String(g.max) : '',
    active: g.active !== false,
    options: g.options.map((o, j) => optionState(o, `g${i}o${j}`)),
  }))
}
export const blankGroup = (key: string): GroupState => ({ key, name: '', choice: 'single', required: false, min: '1', max: '', active: true, options: [blankOption(`${key}o0`)] })

export type Problem = 'name' | 'options' | 'optionName' | 'range' | 'tooFew'
export function problemsOf(g: GroupState): Problem[] {
  const out: Problem[] = []
  if (!g.name.trim()) out.push('name')
  if (!g.options.length) out.push('options')
  if (g.options.some((o) => !o.name.trim())) out.push('optionName')
  if (g.choice === 'multi') {
    const min = g.required ? Number(g.min) || 1 : 0
    const max = g.max === '' ? null : Number(g.max)
    if (max != null && max < Math.max(min, 1)) out.push('range')
    else if (min > g.options.length) out.push('tooFew')
  }
  return out
}

export function ruleOf(g: Pick<GroupState, 'choice' | 'required' | 'min' | 'max'>): { min: number; max: number | null } {
  if (g.choice === 'single') return { min: g.required ? 1 : 0, max: 1 }
  const max = g.max === '' ? null : Math.max(1, Number(g.max) || 1)
  return { min: g.required ? Math.max(1, Number(g.min) || 1) : 0, max }
}

export function moved<T>(list: readonly T[], i: number, by: -1 | 1): T[] {
  const j = i + by
  if (j < 0 || j >= list.length) return [...list]
  const out = [...list]
  ;[out[i], out[j]] = [out[j]!, out[i]!]
  return out
}

const one = (v: unknown) => (Array.isArray(v) ? v[0] : v)
const text = (v: unknown) => String(one(v) ?? '').trim()

export function groupsPayload(fields: Record<string, unknown>) {
  const groups = new Map<number, Map<number, true>>()
  for (const name of Object.keys(fields)) {
    const m = /^g(\d+)\.(?:o(\d+)\.)?/.exec(name)
    if (!m) continue
    const n = Number(m[1])
    if (!groups.has(n)) groups.set(n, new Map())
    if (m[2] !== undefined) groups.get(n)!.set(Number(m[2]), true)
  }
  const out = [...groups.keys()].sort((a, b) => a - b).map((n) => {
    const f = (k: string) => fields[`g${n}.${k}`]
    const choice: Choice = text(f('choice')) === 'multi' ? 'multi' : 'single'
    const rule = ruleOf({ choice, required: text(f('required')) === '1', min: text(f('min')), max: text(f('max')) })
    const options = [...groups.get(n)!.keys()].sort((a, b) => a - b).map((m) => {
      const o = (k: string) => f(`o${m}.${k}`)
      const id = text(o('id'))
      return { ...(id ? { id } : {}), name: text(o('name')), price: toCents(one(o('price'))), available: text(o('available')) === '1' }
    })
    const id = text(f('id'))
    return { ...(id ? { id } : {}), name: text(f('name')), choice, min: rule.min, ...(rule.max != null ? { max: rule.max } : {}), active: text(f('active')) === '1', options }
  })
  const productId = text(fields.productId)
  return { ...(productId ? { productId } : {}), groups: out }
}

export function currencySign(currency: string | undefined, language: string): string {
  const code = currency ?? 'EUR'
  try {
    return new Intl.NumberFormat(language, { style: 'currency', currency: code }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? code
  } catch {
    return code
  }
}

export function ruleKey(g: Pick<GroupState, 'choice' | 'required' | 'min' | 'max'>): { key: 'one' | 'upTo' | 'range' | 'exactly' | 'atLeast' | 'any'; min: number; max: number } {
  const { min, max } = ruleOf(g)
  if (g.choice === 'single') return { key: 'one', min, max: 1 }
  if (!g.required) return max == null ? { key: 'any', min, max: 0 } : { key: 'upTo', min, max }
  if (max == null) return { key: 'atLeast', min, max: 0 }
  return min === max ? { key: 'exactly', min, max } : { key: 'range', min, max }
}
