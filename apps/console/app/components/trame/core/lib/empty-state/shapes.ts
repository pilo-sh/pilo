export type EmptyIconName = 'cart' | 'search' | 'heart' | 'bell' | 'package' | 'filter' | 'user' | 'inbox'

export interface EmptyAction {
  label: string
  action: string
  record?: Record<string, unknown>
}
