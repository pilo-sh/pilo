export type ActResult =
  | { ok: true; data?: Record<string, unknown> }
  | { ok: false; error: string; message?: string; fields?: string[] | Record<string, unknown>; data?: Record<string, unknown> }

export type Act = (action: string, payload?: Record<string, unknown>) => Promise<ActResult>

export interface QueryPage<T = Record<string, unknown>> {
  items: T[]
  after?: string | number | null
}

export type Query = (action: string, args?: Record<string, unknown>) => Promise<unknown>

export { fieldNames, HOST_ACTIONS, isHostAction, type HostAction } from './lib/act.ts'

export interface HostBase {
  href(action: string, record?: Record<string, unknown>): string | null
  label(key: string, params?: Record<string, string | number>): string | undefined
  money(cents: number, currency?: string): string
  can?(action: string): boolean
  asset?(src: string): string
  language?: 'fr' | 'en'
  currentPath?: string | null
}

export interface HostVerbs {
  act?: Act
  query?: Query
  go?(action: string, record?: Record<string, unknown>): Promise<void>
}
