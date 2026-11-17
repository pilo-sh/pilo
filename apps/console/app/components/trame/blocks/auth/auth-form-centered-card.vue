<script setup lang="ts">
import type { PropType } from 'vue'
import { createReusableTemplate } from '@/components/trame/ui/lib/reuse'
import type { MoodName } from '@/components/trame/core/define.ts'
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { ArrowLeft, Building2, KeyRound } from '@lucide/vue'
import { Button } from '@/components/trame/ui/button'
import { Checkbox } from '@/components/trame/ui/checkbox'
import { FieldError } from '@/components/trame/ui/field'
import { Input } from '@/components/trame/ui/input'
import { Label } from '@/components/trame/ui/label'
import { PasswordInput } from '@/components/trame/ui/password-input'
import { PasswordStrength } from '@/components/trame/ui/password-strength'
import { useBlockContext, useLabels, useAction } from '@/components/trame/host/index.ts'
import { brandMarkOf } from '@/components/trame/core/lib/brand-marks.ts'
import type { AuthMode, AuthLink, AuthErrors, AuthOptions, AuthSso, CodeFieldSlot } from '@/components/trame/core/lib/auth-form/shapes.ts'

export interface AuthFormCenteredCardProps {
  title: string
  lead?: string
  mode: 'sign-in' | 'sign-up' | 'reset' | 'new-password' | 'magic-link' | 'passkey' | 'sso'
  submit: { label: string; action: string }
  providers?: {
    label: string
    action: string
    record?: Record<string, unknown>
    icon?: 'google' | 'apple' | 'github' | 'facebook' | 'x' | 'gitlab' | 'discord'
  }[]
  switchTo?: { label: string; action: string; text?: string }
  forgot?: string
  back?: { label: string; action?: string; record?: Record<string, unknown>; url?: string }
  resend?: string
  alternate?: { label: string; action?: string; record?: Record<string, unknown>; url?: string }
  sso?: { action?: string; label?: string; by?: 'email' | 'team' }
  side?: {
    image?: string
    alt?: string
    text?: string
    benefits?: { title: string; text?: string }[]
    person?: { name: string; role?: string; avatar?: string }
  }
  steps?: string[]
  errors?: {
    summary?: string
    name?: string
    email?: string
    password?: string
    confirm?: string
    team?: string
  }
  values?: { email?: string; name?: string; team?: string }
  options?: {
    brand?: string
    rememberMe?: boolean
    terms?: { label: string; action?: string; record?: Record<string, unknown>; url?: string }
    legal?: { label: string; action?: string; record?: Record<string, unknown>; url?: string }[]
    mood?: MoodName
  }
}

export type Field = 'name' | 'email' | 'password' | 'confirm' | 'code' | 'team'

const LABELS = {
  'auth.name': ['Nom', 'Name'],
  'auth.newPassword': ['Nouveau mot de passe', 'New password'],
  'auth.confirm': ['Confirmer le mot de passe', 'Confirm the password'],
  'auth.show': ['Afficher', 'Show'],
  'auth.hide': ['Masquer', 'Hide'],
  'auth.remember': ['Rester connecté', 'Stay signed in'],
  'auth.forgot': ['Mot de passe oublié ?', 'Forgot your password?'],
  'auth.resend': ['Renvoyer', 'Send again'],
  'auth.accept': ['J’accepte les', 'I accept the'],
  'auth.or': ['ou', 'or'],
  'auth.orWith': ['ou continuer avec', 'or continue with'],
  'auth.rule': ['8 caractères au moins', 'At least 8 characters'],
  'auth.mismatch': ['Les deux mots de passe doivent être identiques', 'The two passwords must match'],
  'auth.problem': ['Le formulaire a un problème', 'The form has a problem'],
  'auth.sentTo': ['Envoyé à', 'Sent to'],
  'auth.sent': ['Envoyé', 'Sent'],
  'auth.strength0': ['Trop court', 'Too short'],
  'auth.strength1': ['Faible', 'Weak'],
  'auth.strength2': ['Moyen', 'Fair'],
  'auth.strength3': ['Solide', 'Strong'],
  'auth.legal': ['Informations légales', 'Legal'],
  'auth.sso': ['Continuer avec le SSO', 'Continue with SSO'],
  'auth.workEmail': ['E-mail professionnel', 'Work email'],
  'auth.team': ['Identifiant de l’équipe', 'Team ID'],
} as const

const useCan = () => {
  const ctx = useBlockContext()
  return (action: string | undefined | null): boolean => !!action && (ctx.can ? ctx.can(action) : ctx.href(action) !== null || !!ctx.act)
}

const props = defineProps<AuthFormCenteredCardProps>()

const ctx = useBlockContext()

const t = useLabels(LABELS)

const uid = useId()

const to = (a?: string | null, record?: Record<string, unknown>) => (a ? ctx.href(a, record) : null)

const id = (name: string) => `${uid}-${name}`

const formAction = computed(() => ctx.href(props.submit.action) ?? undefined)

const hasPassword = computed(() => props.mode === 'sign-in' || props.mode === 'sign-up' || props.mode === 'new-password')

const ssoTeam = computed(() => props.mode === 'sso' && props.sso?.by === 'team')

const hasEmail = computed(
  () =>
    props.mode === 'sign-in' || props.mode === 'sign-up' || props.mode === 'reset' || props.mode === 'magic-link' || (props.mode === 'sso' && !ssoTeam.value),
)

const hasCode = computed(() => false)

const newPassword = computed(() => props.mode === 'sign-up' || props.mode === 'new-password')

const can = useCan()

const ssoTo = computed(() => (props.mode === 'sign-in' && can(props.sso?.action) ? to(props.sso?.action) : null))

const ownProviders = computed(() => (props.mode === 'sign-in' || props.mode === 'sign-up' || props.mode === 'magic-link' ? (props.providers ?? []) : []))

const entries = computed(() => [
  ...ownProviders.value.map((p) => ({ action: p.action, label: p.label, icon: p.icon, to: ctx.href(p.action, p.record), sso: false })),
  ...(ssoTo.value ? [{ action: props.sso!.action!, label: props.sso?.label ?? t('auth.sso'), icon: undefined, to: ssoTo.value, sso: true }] : []),
])

const withProviders = computed(() => entries.value.length > 0)

const providersFirst = computed(() => withProviders.value && true)

const center = computed(() => false)

const sendsAgain = computed(() => hasCode.value || props.mode === 'magic-link')

const otherWay = computed(() => !!props.alternate && !hasPassword.value)

const name = ref(props.values?.name ?? '')

const email = ref(props.values?.email ?? '')

const team = ref(props.values?.team ?? '')

const password = ref('')

const confirm = ref('')

const showPassword = ref(false)

const score = computed(() => {
  const p = password.value
  if (p.length < 8) return 0
  return 1 + Number(/[a-z]/.test(p) && /[A-Z]/.test(p)) + Number(/[\d\W_]/.test(p))
})

const strengthLabels = computed<[string, string, string, string]>(() => [t('auth.strength0'), t('auth.strength1'), t('auth.strength2'), t('auth.strength3')])

const mismatch = computed(() => confirm.value.length > 0 && confirm.value !== password.value)

const sub = useAction(() => props.submit.action)

const again = useAction(() => props.resend)

const { pending } = sub

const summaryText = computed(() => sub.error.value ?? props.errors?.summary)

const idField = computed<Field>(() => (ssoTeam.value ? 'team' : 'email'))

const fieldError = (k: Field) => (props.errors as AuthErrors | undefined)?.[k]

const invalid = (k: Field) => !!fieldError(k) || sub.invalid(k)

const describe = (k: Field, extra?: string) =>
  [fieldError(k) ? id(`${k}-error`) : '', sub.invalid(k) ? id('summary') : '', extra].filter(Boolean).join(' ') || undefined

const summary = ref<HTMLElement | null>(null)

onMounted(() => {
  if (props.errors?.summary) summary.value?.focus()
})

watch(sub.error, (e) => {
  if (e) void nextTick(() => summary.value?.focus())
})

const [DefineBrandMark, BrandMark] = createReusableTemplate<{ mark: ReturnType<typeof brandMarkOf> }>({
  props: { mark: Object as PropType<ReturnType<typeof brandMarkOf>> }
})
</script>

<template>
  <section :class="options?.mood && `mood-${options.mood}`" class="relative isolate">
    <DefineBrandMark v-slot="{ mark }"
      ><svg v-if="mark" class="size-4 shrink-0 overflow-visible" :viewBox="mark.viewBox" fill="currentColor" aria-hidden="true" focusable="false">
        <path v-for="(p, i) in mark.paths" :key="i" :d="p.d" :fill="p.fill" /></svg
    ></DefineBrandMark>
    <div class="mx-auto grid max-w-7xl gap-8 px-5 py-section-sm sm:px-8"
      ><div class="flex min-w-0 flex-col justify-center mx-auto w-full max-w-md"
        ><div class="rounded-panel border border-border-soft bg-card p-7 sm:p-9">
          <Button v-if="back && to(back.action, back.record)" as-child variant="ghost" size="sm" class="-ml-3 mb-4">
            <component :is="ctx.Link" :to="to(back.action, back.record)"><ArrowLeft class="size-4" aria-hidden="true" />{{ back.label }}</component>
          </Button>
          <p v-if="options?.brand" class="text-eyebrow mb-4 text-brand-text">{{ options.brand }}</p>
          <h2 class="text-display-sm text-balance break-words">{{ title }}</h2>
          <p v-if="lead" class="mt-2 text-muted-foreground break-words">{{ lead }}</p>

          <div v-if="providersFirst" class="mt-6 grid gap-2">
            <Button v-for="p in entries" :key="p.action + p.label" as-child variant="outline" size="lg" class="w-full">
              <component :is="ctx.Link" :to="p.to"
                ><Building2 v-if="p.sso" class="size-4" aria-hidden="true" /><BrandMark v-else :mark="brandMarkOf(p.icon)" />{{ p.label }}</component
              >
            </Button>
            <div class="my-2 flex items-center gap-3 text-sm text-muted-foreground" aria-hidden="true">
              <span class="h-px flex-1 bg-border" />{{ t('auth.or') }}<span class="h-px flex-1 bg-border" />
            </div>
          </div>

          <div
            v-if="summaryText"
            :id="id('summary')"
            ref="summary"
            role="alert"
            tabindex="-1"
            class="mt-6 rounded-control border border-destructive-border bg-destructive-soft px-4 py-3 text-sm text-destructive outline-none focus-ring"
          >
            <p class="font-medium">{{ t('auth.problem') }}</p>
            <p class="mt-0.5 break-words">{{ summaryText }}</p>
          </div>

          <form method="post" :action="formAction" :class="providersFirst ? 'mt-0' : 'mt-6'" class="grid gap-5" novalidate @submit="sub.onSubmit">
            <div v-if="mode === 'sign-up'" class="grid gap-2">
              <Label :for="id('name')">{{ t('auth.name') }}</Label>
              <Input
                :id="id('name')"
                name="name"
                type="text"
                size="lg"
                autocomplete="name"
                :model-value="name"
                :aria-invalid="invalid('name') || undefined"
                :aria-describedby="describe('name')"
                @update:model-value="name = String($event)"
              />
              <FieldError v-if="fieldError('name')" :id="id('name-error')">{{ errors?.name }}</FieldError>
            </div>

            <div v-if="hasEmail || ssoTeam" class="grid gap-2">
              <Label :for="id(idField)">{{ ssoTeam ? t('auth.team') : mode === 'sso' ? t('auth.workEmail') : ctx.label('form.email') }}</Label>
              <Input
                :id="id(idField)"
                :name="idField"
                :type="ssoTeam ? 'text' : 'email'"
                size="lg"
                :autocomplete="ssoTeam ? 'off' : 'email'"
                :inputmode="ssoTeam ? undefined : 'email'"
                :autocapitalize="ssoTeam ? 'none' : undefined"
                :spellcheck="ssoTeam ? false : undefined"
                required
                :model-value="ssoTeam ? team : email"
                :aria-invalid="invalid(idField) || undefined"
                :aria-describedby="describe(idField)"
                @update:model-value="ssoTeam ? (team = String($event)) : (email = String($event))"
              />
              <FieldError v-if="fieldError(idField)" :id="id(`${idField}-error`)">{{ fieldError(idField) }}</FieldError>
            </div>

            <div v-if="hasPassword" class="grid gap-2">
              <div class="flex items-baseline justify-between gap-3">
                <Label :for="id('password')">{{ mode === 'new-password' ? t('auth.newPassword') : ctx.label('form.password') }}</Label>
                <component
                  :is="ctx.Link"
                  v-if="mode === 'sign-in' && forgot && to(forgot)"
                  :to="to(forgot)"
                  class="focus-ring rounded-control text-sm text-brand-text underline-offset-4 hover:underline"
                  >{{ t('auth.forgot') }}</component
                >
              </div>
              <PasswordInput
                :id="id('password')"
                v-model="password"
                v-model:visible="showPassword"
                name="password"
                required
                :minlength="newPassword ? 8 : undefined"
                :autocomplete="newPassword ? 'new-password' : 'current-password'"
                :invalid="invalid('password')"
                :aria-describedby="describe('password', newPassword ? id('rule') : undefined)"
                :show-label="t('auth.show')"
                :hide-label="t('auth.hide')"
              />
              <FieldError v-if="fieldError('password')" :id="id('password-error')">{{ errors?.password }}</FieldError>
              <template v-if="newPassword">
                <p :id="id('rule')" class="text-sm text-muted-foreground">{{ t('auth.rule') }}</p>
                <PasswordStrength :score="score" :labels="strengthLabels" />
              </template>
            </div>

            <div v-if="mode === 'new-password'" class="grid gap-2">
              <Label :for="id('confirm')">{{ t('auth.confirm') }}</Label>
              <PasswordInput
                :id="id('confirm')"
                v-model="confirm"
                v-model:visible="showPassword"
                name="confirm"
                required
                autocomplete="new-password"
                :invalid="invalid('confirm') || mismatch"
                :aria-describedby="describe('confirm', mismatch ? id('mismatch') : undefined)"
                :show-label="t('auth.show')"
                :hide-label="t('auth.hide')"
              />
              <FieldError v-if="fieldError('confirm')" :id="id('confirm-error')">{{ errors?.confirm }}</FieldError>
              <p v-if="mismatch" :id="id('mismatch')" class="text-sm text-destructive">{{ t('auth.mismatch') }}</p>
            </div>

            <div v-if="mode === 'sign-in' && options?.rememberMe" class="flex items-center gap-2">
              <Checkbox :id="id('remember')" name="remember" value="1" />
              <Label :for="id('remember')" class="font-normal">{{ t('auth.remember') }}</Label>
            </div>

            <div v-if="mode === 'sign-up' && options?.terms" class="flex items-start gap-2">
              <Checkbox :id="id('terms')" name="terms" value="1" required class="mt-0.5" />
              <Label :for="id('terms')" class="inline text-sm leading-snug font-normal">
                {{ t('auth.accept') }}
                <component
                  :is="ctx.Link"
                  v-if="to(options.terms.action, options.terms.record)"
                  :to="to(options.terms.action, options.terms.record)"
                  class="focus-ring rounded-control text-brand-text underline underline-offset-4"
                  >{{ options.terms.label }}</component
                >
                <template v-else>{{ options.terms.label }}</template>
              </Label>
            </div>

            <Button type="submit" size="lg" class="w-full" :disabled="pending" :aria-busy="pending || undefined"
              ><KeyRound v-if="mode === 'passkey'" class="size-4" aria-hidden="true" />{{ submit.label }}</Button
            >
          </form>

          <div v-if="(sendsAgain && resend) || otherWay" class="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm">
            <form
              v-if="sendsAgain && resend"
              method="post"
              :action="ctx.href(resend) ?? undefined"
              class="flex flex-wrap items-baseline gap-x-2"
              @submit="again.onSubmit"
            >
              <Button
                type="submit"
                variant="link"
                size="sm"
                class="h-auto px-0"
                :disabled="again.pending.value"
                :aria-busy="again.pending.value || undefined"
                >{{ t('auth.resend') }}</Button
              >
              <span role="status" class="text-sm break-words empty:hidden" :class="again.failed.value ? 'text-destructive' : 'text-muted-foreground'">{{
                again.error.value ?? (again.result.value?.ok ? t('auth.sent') : '')
              }}</span>
            </form>
            <component
              :is="ctx.Link"
              v-if="otherWay && alternate && (to(alternate.action, alternate.record) ?? alternate.url)"
              :to="to(alternate.action, alternate.record) ?? alternate.url"
              class="focus-ring rounded-control text-brand-text underline-offset-4 hover:underline"
              >{{ alternate.label }}</component
            >
          </div>

          <div v-if="withProviders && undefined" class="mt-6 grid gap-2">
            <div class="mb-2 flex items-center gap-3 text-sm text-muted-foreground" aria-hidden="true">
              <span class="h-px flex-1 bg-border" />{{ t('auth.orWith') }}<span class="h-px flex-1 bg-border" />
            </div>
            <Button v-for="p in entries" :key="p.action + p.label" as-child variant="outline" size="lg" class="w-full">
              <component :is="ctx.Link" :to="p.to"
                ><Building2 v-if="p.sso" class="size-4" aria-hidden="true" /><BrandMark v-else :mark="brandMarkOf(p.icon)" />{{ p.label }}</component
              >
            </Button>
          </div>

          <p v-if="switchTo && to(switchTo.action)" class="mt-6 text-center text-sm text-muted-foreground">
            <template v-if="switchTo.text">{{ `${switchTo.text} ` }}</template>
            <component
              :is="ctx.Link"
              :to="to(switchTo.action)"
              class="focus-ring rounded-control font-medium text-brand-text underline-offset-4 hover:underline"
              >{{ switchTo.label }}</component
            >
          </p>

          <ul
            v-if="options?.legal?.length && true"
            :aria-label="t('auth.legal')"
            class="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
          >
            <li v-for="l in options.legal" :key="l.label">
              <component
                :is="ctx.Link"
                v-if="to(l.action, l.record) ?? l.url"
                :to="to(l.action, l.record) ?? l.url"
                class="focus-ring rounded-control underline underline-offset-4 hover:text-foreground"
                >{{ l.label }}</component
              >
              <template v-else>{{ l.label }}</template>
            </li>
          </ul>
        </div></div
      ></div
    >
  </section>
</template>
