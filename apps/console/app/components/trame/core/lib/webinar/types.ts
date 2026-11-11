import type { PersonRecord } from '@/components/trame/core/records.ts'

export interface SharedFields {
  agenda: { time?: string; title: string; text?: string }[]
  consent: string
  date: string
  format: string
  lead: string
  options: { eyebrow?: string; formTitle?: string; askName?: boolean; status?: 'success' | 'error'; statusText?: string }
  registerAction: string
  speakers: (Pick<PersonRecord, 'name' | 'role' | 'avatar'> & { alt?: string })[]
  submitLabel: string
  time: string
  title: string
}
