import type { ActResult } from '../contract.ts'

export const fieldNames = (r: ActResult | null | undefined): string[] => {
  const f = r && !r.ok ? r.fields : undefined
  return Array.isArray(f) ? f : f && typeof f === 'object' ? Object.keys(f) : []
}

export const HOST_ACTIONS = {
  cartOpen: 'host.cart.open',
  cartClose: 'host.cart.close',
  prefetch: 'host.prefetch',
} as const
export type HostAction = (typeof HOST_ACTIONS)[keyof typeof HOST_ACTIONS]

export const isHostAction = (action: string): boolean => action.startsWith('host.')
