import { computed, onMounted, ref } from 'vue'
import { useLabels } from '../context.ts'
import { useAction } from '../actions.ts'

export type SubscribeState = 'subscribed' | 'already' | 'invalid' | 'too_many' | 'error'

export function useSubscribe(action: () => string | undefined, consentText?: () => string | undefined) {
  const t = useLabels({
    'newsletter.done': ['C’est noté : vous êtes inscrit.', 'Done: you are subscribed.'],
    'newsletter.already': ['Vous êtes déjà inscrit.', 'You are already subscribed.'],
    'newsletter.invalid': ['Vérifiez l’adresse e-mail.', 'Check the email address.'],
    'newsletter.tooMany': ['Trop de tentatives, réessayez dans un moment.', 'Too many attempts, try again in a moment.'],
  })
  const startedAt = ref<number | null>(null)
  onMounted(() => {
    startedAt.value = Date.now()
  })
  const sub = useAction(action, () => ({
    ...(startedAt.value ? { startedAt: startedAt.value } : {}),
    ...(consentText?.() ? { consentText: consentText() } : {}),
  }))

  const state = computed<SubscribeState | null>(() => {
    const r = sub.result.value
    if (!r) return null
    const code = (r.ok ? undefined : r.error) ?? r.data?.code
    if (code === 'already') return 'already'
    if (r.ok) return 'subscribed'
    if (code === 'invalid') return 'invalid'
    if (code === 'too_many') return 'too_many'
    return 'error'
  })
  const said = computed(() => {
    switch (state.value) {
      case 'subscribed': return t('newsletter.done')
      case 'already': return t('newsletter.already')
      case 'invalid': return sub.message.value ?? t('newsletter.invalid')
      case 'too_many': return t('newsletter.tooMany')
      case 'error': return sub.error.value
      default: return null
    }
  })
  const failed = computed(() => state.value === 'invalid' || state.value === 'too_many' || state.value === 'error')
  const emailInvalid = computed(() => state.value === 'invalid' || (state.value === 'error' && sub.invalid('email')))

  return { sub, state, said, failed, emailInvalid, startedAt, pending: sub.pending, onSubmit: sub.onSubmit }
}
