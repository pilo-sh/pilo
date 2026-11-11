import { dateFormat } from '../intl.ts'

export type FilterFieldType = 'text' | 'number' | 'date' | 'select' | 'boolean'

export const FILTER_OPERATORS = [
  'is',
  'is_not',
  'contains',
  'not_contains',
  'starts_with',
  'gt',
  'gte',
  'lt',
  'lte',
  'on',
  'before',
  'after',
  'is_true',
  'is_false',
  'is_empty',
  'is_not_empty',
] as const
export type FilterOperator = (typeof FILTER_OPERATORS)[number]

export const OPERATORS_BY_TYPE: Record<FilterFieldType, readonly FilterOperator[]> = {
  text: ['contains', 'not_contains', 'is', 'is_not', 'starts_with', 'is_empty', 'is_not_empty'],
  number: ['is', 'is_not', 'gt', 'gte', 'lt', 'lte', 'is_empty', 'is_not_empty'],
  date: ['on', 'before', 'after', 'is_empty', 'is_not_empty'],
  select: ['is', 'is_not', 'is_empty', 'is_not_empty'],
  boolean: ['is_true', 'is_false'],
}

export const VALUELESS: readonly FilterOperator[] = ['is_true', 'is_false', 'is_empty', 'is_not_empty']

export type FilterField = { key: string; label: string; type: FilterFieldType; options?: { value: string; label: string }[] }
export type FilterCondition = { field: string; operator: FilterOperator; value?: string }
export type FilterMatch = 'all' | 'any'

export function operatorsFor(field?: FilterField | null): readonly FilterOperator[] {
  return field ? OPERATORS_BY_TYPE[field.type] : FILTER_OPERATORS
}

export const needsValue = (op: FilterOperator | string) => !VALUELESS.includes(op as FilterOperator)

export const conditionName = (i: number, part: 'field' | 'operator' | 'value') => `conditions[${i}][${part}]`

export function isComplete(c: { field: string; operator: string; value?: string }, fields: FilterField[]): boolean {
  const f = fields.find((x) => x.key === c.field)
  if (!f || !(OPERATORS_BY_TYPE[f.type] as readonly string[]).includes(c.operator)) return false
  return !needsValue(c.operator) || (c.value ?? '').trim() !== ''
}

export function payloadConditions(rows: { field: string; operator: string; value?: string }[], fields: FilterField[]): FilterCondition[] {
  return rows
    .filter((r) => isComplete(r, fields))
    .map((r) => (needsValue(r.operator) ? { field: r.field, operator: r.operator as FilterOperator, value: r.value!.trim() } : { field: r.field, operator: r.operator as FilterOperator }))
}

export function keptParams(href: string | null | undefined): [string, string][] {
  if (!href) return []
  const q = href.split('#')[0]!.split('?')[1]
  if (!q) return []
  return [...new URLSearchParams(q).entries()].filter(([k]) => k !== 'match' && k !== 'name' && !k.startsWith('conditions['))
}

export function addressWithout(href: string | null | undefined, keep: [string, string][]): string | undefined {
  if (!href) return undefined
  const path = href.split('#')[0]!.split('?')[0]!
  const s = new URLSearchParams(keep).toString()
  return s ? `${path}?${s}` : path || '?'
}

export function valueText(field: FilterField | undefined, value: string | undefined, language: string): string {
  const v = (value ?? '').trim()
  if (!v || !field) return v
  if (field.type === 'select') return field.options?.find((o) => o.value === v)?.label ?? v
  if (field.type === 'date') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
    if (!m) return v
    const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return dateFormat(language === 'fr' ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(at)
  }
  return v
}
