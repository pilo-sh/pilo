export const AUTH_MODES = ['sign-in', 'sign-up', 'reset', 'new-password'] as const
export const PASSWORDLESS_MODES = ['magic-link', 'passkey', 'sso'] as const
export const AUTH_FORM_MODES = [...AUTH_MODES, ...PASSWORDLESS_MODES] as const
export const CODE_MODES = ['two-factor', 'verify-email'] as const
export type AuthMode = (typeof AUTH_FORM_MODES)[number] | (typeof CODE_MODES)[number]

export type AuthLink = { label: string; action?: string; record?: Record<string, unknown>; url?: string }
export type AuthErrors = { summary?: string; name?: string; email?: string; password?: string; confirm?: string; code?: string; team?: string }
export type AuthSso = { action?: string; label?: string; by?: 'email' | 'team' }
export type AuthOptions = { brand?: string; rememberMe?: boolean; terms?: AuthLink; legal?: AuthLink[] }
export type AuthSide = {
  image?: string
  alt?: string
  text?: string
  benefits?: { title: string; text?: string }[]
  person?: { name: string; role?: string; avatar?: string }
}
export type CodeFieldSlot = { id: string; invalid: boolean; describedby?: string; error?: string; errorId: string }
