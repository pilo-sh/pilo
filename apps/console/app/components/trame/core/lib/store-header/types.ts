import type { CartLineRecord } from '@/components/trame/core/records.ts'

export interface NavTarget { label: string; action?: string; record?: Record<string, unknown>; url?: string }
export interface NavEntry extends NavTarget { children?: (NavTarget & { description?: string })[]; current?: boolean; highlight?: boolean }

export interface SharedFields {
  account: { action: string; name?: string; signedIn?: boolean; credit?: number; entries?: (NavTarget & { status?: string })[]; signOut?: NavTarget }
  announcement: string
  cart: { action: string; count: number; subtotal?: number; lines?: CartLineRecord[]; freeShippingThreshold?: number; checkout?: string }
  links: NavEntry[]
  logo: string
  name: string
  options?: { sticky?: StickyMode; border?: boolean; mono?: boolean; mood?: string }
  search: string
  quickSearch: string
}

export type StickyMode = boolean | 'always' | 'smart' | 'none'

export interface QuickResult { label: string; action?: string; record?: Record<string, unknown>; url?: string; image?: string; meta?: string }
