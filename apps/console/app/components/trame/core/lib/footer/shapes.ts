import type { LinkValue } from '@/components/trame/core/define.ts'

export interface FooterBlockProps {
  name: string
  columns: { title: string; links: LinkValue[] }[]
  contact: { email?: string; phone?: string; address?: string; hours?: string }
  social: { network: string; kind?: string; action?: string; url?: string }[]
  payments: (string | { name: string; kind?: string })[]
  marks: { label: string }[]
  newsletter: { title: string; text?: string; action: string; button?: string }
  apps: { ios?: LinkValue; android?: LinkValue; qr?: string }
  legal: string
  legalLinks: LinkValue[]
  options: { locale?: string; year?: number; mood?: unknown }
}
