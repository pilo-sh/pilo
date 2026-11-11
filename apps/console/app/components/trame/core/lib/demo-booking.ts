import { dateFormat } from '../intl.ts'

export const BOOKING_LABELS = {
  'demoBooking.pick': ['Choisissez un créneau', 'Pick a time'],
  'demoBooking.call': ['Votre démo', 'Your demo'],
  'demoBooking.day': ['Jour', 'Day'],
  'demoBooking.full': ['Complet', 'Full'],
  'demoBooking.count': ['{n} créneaux', '{n} times'],
  'demoBooking.countOne': ['1 créneau', '1 time'],
  'demoBooking.loading': ['Chargement des créneaux libres…', 'Loading free times…'],
  'demoBooking.empty': ['Aucun créneau libre cette semaine. Laissez vos coordonnées, nous vous rappelons.', 'No free time this week. Leave your details and we’ll call you back.'],
  'demoBooking.instead': ['Aucun horaire ne convient ? Demander un rappel', 'None of these work? Request a call back'],
  'demoBooking.backToTimes': ['Revenir aux créneaux', 'Back to the times'],
  'demoBooking.callbackTitle': ['Être rappelé', 'Request a call back'],
  'demoBooking.callbackLead': ['Laissez votre numéro : nous vous appelons pour trouver un moment.', 'Leave your number and we’ll call you to find a time.'],
  'demoBooking.noSlot': ['Choisissez un créneau ci-dessus.', 'Pick a time above.'],
  'demoBooking.change': ['Changer', 'Change'],
  'demoBooking.zone': ['Heures en {zone}', 'Times in {zone}'],
  'demoBooking.name': ['Nom complet', 'Full name'],
  'demoBooking.email': ['E-mail professionnel', 'Work email'],
  'demoBooking.company': ['Entreprise', 'Company'],
  'demoBooking.teamSize': ['Taille de l’équipe', 'Team size'],
  'demoBooking.teamAny': ['Choisir', 'Choose'],
  'demoBooking.phone': ['Téléphone', 'Phone'],
  'demoBooking.message': ['Ce que vous aimeriez voir', 'What you would like to see'],
  'demoBooking.optional': ['facultatif', 'optional'],
  'demoBooking.book': ['Réserver la démo', 'Book the demo'],
  'demoBooking.callback': ['Demander un rappel', 'Request a call back'],
  'demoBooking.booked': ['C’est réservé', 'You’re booked'],
  'demoBooking.requested': ['Demande envoyée', 'Request sent'],
  'demoBooking.requestedLead': ['Nous vous rappelons pour fixer un moment.', 'We’ll call you to set a time.'],
  'demoBooking.calendar': ['Ajouter à l’agenda', 'Add to calendar'],
} as const

export const TEAM_SIZES = ['1–10', '11–50', '51–200', '201–1,000', '1,000+'] as const

export interface BookingSlot { id: string | number; start: string }
export interface BookingDay { date: string; slots: BookingSlot[] }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

export function readSlots(answer: unknown): { days: BookingDay[]; timezone?: string } | null {
  const raw = Array.isArray(answer) ? answer : answer && typeof answer === 'object' ? (answer as { days?: unknown }).days : null
  if (!Array.isArray(raw)) return null
  const days = raw
    .filter((d): d is { date: string; slots?: unknown } => !!d && typeof d === 'object' && DATE.test(String((d as { date?: unknown }).date)))
    .map((d) => ({
      date: d.date,
      slots: (Array.isArray(d.slots) ? d.slots : []).filter(
        (s): s is BookingSlot => !!s && typeof s === 'object' && TIME.test(String((s as BookingSlot).start)) && ['string', 'number'].includes(typeof (s as BookingSlot).id),
      ),
    }))
  const zone = !Array.isArray(answer) ? (answer as { timezone?: unknown }).timezone : undefined
  return { days, ...(typeof zone === 'string' && zone ? { timezone: zone } : {}) }
}

const at = (iso: string) => new Date(`${iso.slice(0, 10)}T${iso.slice(11, 16) || '00:00'}:00Z`)
const locale = (language: 'fr' | 'en') => (language === 'fr' ? 'fr-FR' : 'en-US')
const fmt = (language: 'fr' | 'en', o: Intl.DateTimeFormatOptions) => dateFormat(locale(language), { timeZone: 'UTC', ...o })

export const dayParts = (date: string, language: 'fr' | 'en') => {
  const d = at(date)
  return {
    weekday: fmt(language, { weekday: 'short' }).format(d).replace(/\.$/, ''),
    day: fmt(language, { day: 'numeric' }).format(d),
    month: fmt(language, { month: 'short' }).format(d).replace(/\.$/, ''),
  }
}
export const dayLong = (date: string, language: 'fr' | 'en') => fmt(language, { weekday: 'long', month: 'long', day: 'numeric' }).format(at(date))
export const timeOf = (start: string, language: 'fr' | 'en') => fmt(language, { hour: 'numeric', minute: '2-digit' }).format(at(start))
export const slotSummary = (start: string, language: 'fr' | 'en', duration?: string) =>
  [fmt(language, { weekday: 'short', month: 'short', day: 'numeric' }).format(at(start)), timeOf(start, language), duration].filter(Boolean).join(' · ')

export const askedFields = (fields?: readonly string[]) => {
  const want = new Set(fields ?? ['company', 'teamSize'])
  return (['company', 'teamSize', 'phone', 'message'] as const).filter((f) => want.has(f))
}

export const slotCols = (count: number, prefer: number[], exact = false) =>
  (exact && prefer.includes(count) ? count : prefer.find((c) => count <= c || count % c !== 1)) ?? prefer[0]!
export const SLOT_COLS: Record<string, string> = {
  2: 'grid-cols-2', 3: 'grid-cols-3', 4: 'grid-cols-4',
  'sm:3': 'sm:grid-cols-3', 'sm:4': 'sm:grid-cols-4', 'sm:5': 'sm:grid-cols-5',
  'lg:3': 'lg:grid-cols-3', 'lg:4': 'lg:grid-cols-4', 'lg:5': 'lg:grid-cols-5',
}
export const slotGrid = (count: number, wide?: boolean) =>
  [SLOT_COLS[slotCols(count, [3, 2, 4])], SLOT_COLS[`sm:${slotCols(count, [4, 3, 5], true)}`], wide ? SLOT_COLS[`lg:${slotCols(count, [5, 4, 3], true)}`] : ''].filter(Boolean).join(' ')
