export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'
export type FieldType = 'text' | 'longtext' | 'id' | 'money' | 'number' | 'date' | 'datetime' | 'email' | 'phone' | 'status' | 'boolean' | 'select' | 'relation' | 'image' | 'file'

export interface RecordField {
  label: string
  type?: FieldType
  value?: string | number | boolean | null
  tone?: Tone
  action?: string
  record?: Record<string, unknown>
  options?: { value: string; label: string; tone?: Tone }[]
  file?: { name?: string; size?: number }
}
export interface RecordSection { title: string; fields: RecordField[] }
export interface RecordRelated {
  title: string
  total?: number
  columns: { key: string; label: string; type?: FieldType }[]
  rows: Record<string, unknown>[]
  open?: string
  all?: { label: string; action: string }
  create?: { label?: string; action: string }
  empty?: string
}
export interface RecordActivity {
  title: string
  items: { label: string; date: string; by?: string; detail?: string }[]
  empty?: string
}
export interface RecordStatus {
  label: string
  tone?: Tone
  transitions?: { label: string; action: string; tone?: Tone }[]
}
export interface RecordStatusWord { value: string; label: string; tone?: Tone }
export interface RecordConfirm { title: string; text: string; confirmLabel: string }
export interface RecordActions {
  primary?: { label: string; action: string }
  secondary?: { label: string; action: string; tone?: Tone; confirm?: RecordConfirm }[]
  destructive?: { label: string; action: string; confirm: RecordConfirm }
}
export interface RecordBack { label: string; action: string }
export interface RecordProfileCard {
  image?: string
  alt?: string
  tag?: string
  counters?: { label: string; value: string }[]
}
export interface RecordTabLink { id: string; label: string; count?: number; active?: boolean; action: string }
