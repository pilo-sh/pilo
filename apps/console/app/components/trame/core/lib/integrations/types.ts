export interface SharedFields {
  cta: { label: string; action: string; record?: Record<string, unknown> }
  intro: string
  items: { name: string; logo?: string; icon?: string }[]
  title: string
}
