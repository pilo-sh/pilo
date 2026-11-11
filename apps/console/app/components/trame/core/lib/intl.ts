export function isCurrencyCode(currency: unknown): currency is string {
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return false
  try {
    new Intl.NumberFormat('en-US', { style: 'currency', currency })
    return true
  } catch {
    return false
  }
}

export function moneyOf(money: (cents: number, currency?: string) => string, cents: number, currency?: string | null): string {
  if (currency == null || currency === '') return money(cents)
  if (!isCurrencyCode(currency)) return money(cents)
  try {
    return money(cents, currency)
  } catch {
    return money(cents)
  }
}

export const currencyOr = (currency: unknown, fallback = 'EUR'): string => (isCurrencyCode(currency) ? currency : fallback)

export function dateOf(value: unknown): Date | null {
  if (value == null || value === '') return null
  const d = value instanceof Date ? value : typeof value === 'string' || typeof value === 'number' ? new Date(value) : null
  return d && Number.isFinite(d.getTime()) ? d : null
}

export const isValidDate = (value: unknown): boolean => dateOf(value) !== null

export function dayOf(iso: unknown): Date | null {
  return typeof iso === 'string' && iso !== '' ? dateOf(`${iso}T00:00:00Z`) : null
}

export function isoOf(value: unknown): string | null {
  const d = dateOf(value)
  return d ? d.toISOString() : null
}

export type DateInput = Date | number | string | null | undefined

export interface SafeDateFormat {
  format(value: DateInput): string
  formatRange(start: DateInput, end: DateInput): string
  formatToParts(value: DateInput): Intl.DateTimeFormatPart[]
  resolvedOptions(): Intl.ResolvedDateTimeFormatOptions
}

const shown = (value: DateInput) => (value == null || value instanceof Date || typeof value === 'number' ? '' : String(value))

export function dateFormat(locale: string | undefined, options: Intl.DateTimeFormatOptions = {}): SafeDateFormat {
  let f: Intl.DateTimeFormat
  try {
    f = new Intl.DateTimeFormat(locale, options)
  } catch {
    try {
      f = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' })
    } catch {
      f = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC' })
    }
  }
  return {
    format: (value) => {
      const d = dateOf(value)
      return d ? f.format(d) : shown(value)
    },
    formatRange: (start, end) => {
      const a = dateOf(start)
      const b = dateOf(end)
      if (!a) return shown(start)
      if (!b) return f.format(a)
      try {
        return f.formatRange(a, b)
      } catch {
        return f.format(a)
      }
    },
    formatToParts: (value) => {
      const d = dateOf(value)
      return d ? f.formatToParts(d) : [{ type: 'literal', value: shown(value) }]
    },
    resolvedOptions: () => f.resolvedOptions(),
  }
}

export function formatDay(format: SafeDateFormat, iso: unknown): string {
  const d = dayOf(iso)
  return d ? format.format(d) : iso == null ? '' : String(iso)
}
