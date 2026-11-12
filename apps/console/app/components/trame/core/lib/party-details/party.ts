type Party = { min?: number; max: number; size: number }
type PartyField = { type?: string; ask?: string; autocomplete?: string }

export function limits(party: Party): { min: number; max: number; size: number } {
  const min = Math.max(1, party.min ?? 1)
  const max = Math.max(min, party.max)
  return { min, max, size: Math.min(max, Math.max(min, party.size)) }
}

export const guestFields = <F extends PartyField>(fields: readonly F[]): F[] => fields.filter((f) => (f.ask ?? 'everyone') === 'everyone')

export const startValues = (guests: readonly Record<string, string>[] | undefined, size: number): Record<string, string>[] =>
  Array.from({ length: size }, (_, i) => ({ ...(guests?.[i] ?? {}) }))

export function inputOf(field: PartyField, lead: boolean): { type: string; autocomplete: string } {
  const type = field.type === 'email' || field.type === 'tel' || field.type === 'date' ? field.type : 'text'
  return { type, autocomplete: lead ? (field.autocomplete ?? (field.type === 'email' ? 'email' : field.type === 'tel' ? 'tel' : 'on')) : 'off' }
}

export function partyPayload(fields: Record<string, unknown>, bookingId?: string | number): { bookingId?: string | number; size: number; guests: Record<string, string>[] } {
  const guests: Record<string, string>[] = []
  for (const [name, value] of Object.entries(fields)) {
    const m = /^g(\d+)\.(.+)$/.exec(name)
    if (!m) continue
    const i = Number(m[1])
    ;(guests[i] ??= {})[m[2]!] = String(value ?? '')
  }
  const list = guests.filter(Boolean)
  const size = Number(fields.size) || list.length || 1
  return { ...(bookingId !== undefined ? { bookingId } : {}), size, guests: list }
}
