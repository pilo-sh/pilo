import { computed, ref } from 'vue'
import { HOST_ACTIONS } from './core/lib/act.ts'
import { useBlockContext, useLabels, type ActResult } from './context.ts'

export const ACTION_LABELS = {
  'action.pending': ['Un instant…', 'One moment…'],
  'action.failed': ['Cela n’a pas abouti. Vérifiez et réessayez.', 'That did not go through. Check and try again.'],
  'action.signOut': ['Se déconnecter', 'Sign out'],
} as const

export function useCan() {
  const ctx = useBlockContext()
  return (action: string | undefined | null): boolean => {
    if (!action) return false
    if (ctx.can) return ctx.can(action)
    return ctx.href(action) !== null || !!ctx.act
  }
}

export function formPayload(form: HTMLFormElement, submitter?: HTMLElement | null): Record<string, unknown> {
  const data = new FormData(form, submitter instanceof HTMLButtonElement ? submitter : undefined)
  const out: Record<string, unknown> = {}
  for (const [key, value] of data.entries()) {
    if (value instanceof File && !value.name) continue
    const prev = out[key]
    out[key] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value]
  }
  return out
}

export function useAction(
  action: () => string | undefined | null,
  extra?: () => Record<string, unknown>,
  done?: (result: ActResult) => void,
) {
  const ctx = useBlockContext()
  const pending = ref(false)
  const result = ref<ActResult | null>(null)
  const message = ref<string | null>(null)
  const fields = ref<string[]>([])
  const t = useLabels(ACTION_LABELS)
  const failed = computed(() => result.value?.ok === false)
  const error = computed(() => (failed.value ? (message.value ?? t('action.failed')) : null))
  const invalid = (name: string) => fields.value.includes(name)

  async function run(payload: Record<string, unknown> = {}): Promise<ActResult | null> {
    const name = action()
    if (!name || !ctx.act) return null
    pending.value = true
    result.value = null
    message.value = null
    fields.value = []
    try {
      const r = await ctx.act(name, { ...payload, ...(extra?.() ?? {}) })
      result.value = r
      if (!r.ok) {
        message.value = r.message ?? null
        const f = r.fields as unknown
        fields.value = Array.isArray(f) ? f : f && typeof f === 'object' ? Object.keys(f) : []
      } else done?.(r)
      return r
    } catch {
      const r: ActResult = { ok: false, error: 'failed' }
      result.value = r
      return r
    } finally {
      pending.value = false
    }
  }

  function onSubmit(event: Event) {
    if (!ctx.act || !action()) return
    event.preventDefault()
    if (pending.value) return
    const form = event.target as HTMLFormElement
    void run(formPayload(form, (event as SubmitEvent).submitter))
  }

  return { run, onSubmit, pending, result, message, fields, failed, error, invalid, hasAct: !!ctx.act }
}

export function useCart() {
  const ctx = useBlockContext()
  const drawer = computed(() => !!ctx.cartDrawer?.value && !!ctx.cartOpen)
  const hostHas = (name: string) => !!ctx.act && !!ctx.can?.(name)
  return {
    drawer,
    open() {
      if (hostHas(HOST_ACTIONS.cartOpen)) void ctx.act!(HOST_ACTIONS.cartOpen)
      else if (drawer.value && ctx.cartOpen) ctx.cartOpen.value = true
    },
    close() {
      if (hostHas(HOST_ACTIONS.cartClose)) void ctx.act!(HOST_ACTIONS.cartClose)
      else if (ctx.cartOpen) ctx.cartOpen.value = false
    },
    count(fallback?: number | null): number | null | undefined {
      return ctx.cartCount && ctx.cartCount.value !== null ? ctx.cartCount.value : fallback
    },
  }
}
