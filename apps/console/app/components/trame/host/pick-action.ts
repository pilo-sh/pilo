import { computed, ref } from 'vue'
import { useAction, useCan } from '../actions.ts'
import type { ActResult } from '../context.ts'

type Id = string | number

export function usePickAction(
  pendingProp: () => Id | null | undefined = () => undefined,
  errorProp: () => string | null | undefined = () => undefined,
) {
  const can = useCan()
  const current = ref<string | null>(null)
  const busy = ref<Id | null>(null)
  const last = ref<Id | null>(null)
  const act = useAction(() => current.value)
  const pendingId = computed<Id | undefined>(() => busy.value ?? pendingProp() ?? undefined)
  const error = computed(() => act.error.value ?? errorProp() ?? undefined)

  async function run(action: string | undefined | null, payload: Record<string, unknown>, id: Id): Promise<ActResult | null> {
    if (!action || !act.hasAct || busy.value !== null) return null
    current.value = action
    busy.value = id
    last.value = id
    try {
      return await act.run(payload)
    } finally {
      busy.value = null
    }
  }
  return { can, run, pendingId, error, last, result: act.result, failed: act.failed, hasAct: act.hasAct }
}
export type PickAction = ReturnType<typeof usePickAction>
