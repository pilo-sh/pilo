import { computed, ref } from 'vue'
import { useBlockContext } from '../context.ts'
import { useAction, useCan } from '../actions.ts'

type Id = string | number
type CartActions = { set?: string; remove?: string; promo?: string } | undefined

export function useCartLines(actions: () => CartActions) {
  const ctx = useBlockContext()
  const can = useCan()
  const setName = () => actions()?.set ?? 'cart.update'
  const removeName = () => actions()?.remove ?? 'cart.remove'
  const promoName = () => actions()?.promo ?? 'cart.promo'
  const set = useAction(setName)
  const remove = useAction(removeName)
  const promo = useAction(promoName)
  const current = ref<Id | null>(null)

  const href = (name: string) => ctx.href(name) ?? undefined
  return {
    setTo: computed(() => href(setName())),
    removeTo: computed(() => href(removeName())),
    promoTo: computed(() => href(promoName())),
    canSet: computed(() => can(setName())),
    canRemove: computed(() => can(removeName())),
    canPromo: computed(() => can(promoName())),
    promo,
    onSet(event: Event, line: Id) {
      current.value = line
      set.onSubmit(event)
    },
    onRemove(event: Event, line: Id) {
      current.value = line
      remove.onSubmit(event)
    },
    busy: (line: Id) => current.value === line && (set.pending.value || remove.pending.value),
    lineError: (l: { id: Id; error?: string }) => (current.value === l.id ? (set.error.value ?? remove.error.value) : null) ?? l.error ?? null,
  }
}
