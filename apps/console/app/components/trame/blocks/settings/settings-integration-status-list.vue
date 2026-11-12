<script setup lang="ts">
import { computed } from 'vue'
import { Bell, TriangleAlert } from '@lucide/vue'
import { Button } from '@/components/trame/ui/button'
import { useBlockContext, useLabels } from '@/components/trame/host/index.ts'
import type { MoodName } from '@/components/trame/core/define.ts'

export interface SettingsIntegrationStatusListProps {
  title: string
  subtitle?: string
  items: {
    id: string | number
    name: string
    state: 'unknown' | 'operational' | 'degraded' | 'down'
    stateLabel: string
    description?: string
    logo?: string
    lastEvent?: string
    figure?: string
    checked?: string
    incident?: { summary: string; impact?: string; estimate?: string; queued?: string }
    connected?: boolean
  }[]
  actions?: { connect?: string; disconnect?: string; notify?: string; open?: string }
  options?: { empty?: string; mood?: MoodName }
}

const LABELS = {
  'integrations.healthy': ['{ok} sur {total} opérationnels', '{ok} of {total} operational'],
  'integrations.notify': ['Me prévenir du retour', 'Notify me when it recovers'],
  'integrations.impact': ['Ce que cela change pour vous', 'What this changes for you'],
  'integrations.estimate': ['Estimation du fournisseur', 'Provider’s estimate'],
  'integrations.connect': ['Connecter', 'Connect'],
  'integrations.disconnect': ['Déconnecter', 'Disconnect'],
  'integrations.connected': ['Connecté', 'Connected'],
  'integrations.state': ['État', 'State'],
  'integrations.service': ['Service', 'Service'],
  'integrations.lastEvent': ['Dernier événement', 'Last event'],
  'integrations.figure': ['Mesure', 'Figure'],
  'integrations.actions': ['Actions', 'Actions'],
  'integrations.open': ['Ouvrir', 'Open'],
} as const
const DOT: Record<string, string> = { neutral: 'bg-subtle-foreground', info: 'bg-info', success: 'bg-success', warning: 'bg-warning', danger: 'bg-destructive' }
const STATE_TONE = { operational: 'success', degraded: 'warning', down: 'danger', unknown: 'neutral' } as const

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
const rec = (x: object) => x as Record<string, unknown>

const props = defineProps<SettingsIntegrationStatusListProps>()
const ctx = useBlockContext()
const t = useLabels(LABELS)
const empty = computed(() => props.options?.empty ?? ctx.label('list.empty'))
const href = (name?: string, record?: Record<string, unknown>) => (name ? ctx.href(name, record) : null)
const healthy = computed(() => props.items.filter((i) => i.state === 'operational').length)
</script>

<template>
  <section :class="options?.mood && `mood-${options.mood}`">
  <div class="mx-auto max-w-5xl px-4 py-6 sm:px-8 md:py-8">
    <header class="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div class="min-w-0">
        <h2 class="text-display-sm break-words">{{ title }}</h2>
        <p v-if="subtitle" class="mt-1 text-sm text-muted-foreground break-words">{{ subtitle }}</p>
      </div>
      <p v-if="items.length" class="text-sm text-muted-foreground tabular-nums">{{ t('integrations.healthy', { ok: healthy, total: items.length }) }}</p>
    </header>

    <div>
        <p v-if="!items.length" class="rounded-card border border-border bg-card px-5 py-10 text-sm text-muted-foreground">{{ empty }}</p>
        <ul v-else class="divide-y divide-border-soft overflow-hidden rounded-card border border-border bg-card">
          <li v-for="it in items" :key="it.id" class="px-4 py-4 sm:px-5">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div class="flex min-w-0 flex-1 basis-56 items-center gap-3">
                <span class="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-control border border-border-soft bg-muted text-xs font-semibold text-muted-foreground">
                  <img v-if="it.logo" :src="ctx.asset(it.logo)" alt="" loading="lazy" class="size-full object-contain p-1.5" />
                  <template v-else>{{ initials(it.name) }}</template>
                </span>
                <div class="min-w-0">
                  <component v-if="href(actions?.open, rec(it))" :is="ctx.Link" :to="href(actions?.open, rec(it))" class="block font-medium break-words focus-ring rounded-control hover:underline">{{ it.name }}</component><p v-else class="block font-medium break-words">{{ it.name }}</p>
                  <p v-if="it.lastEvent" class="text-sm text-muted-foreground break-words">{{ it.lastEvent }}</p>
                  <p v-if="it.checked" class="text-xs text-muted-foreground">{{ it.checked }}</p>
                </div>
              </div>
              <p v-if="it.figure" class="text-sm text-muted-foreground tabular-nums">{{ it.figure }}</p>
              <p class="inline-flex items-center gap-2 text-sm font-medium" :class="it.state === 'degraded' ? 'text-warning-foreground' : it.state === 'down' ? 'text-destructive' : it.state === 'operational' ? 'text-success-foreground' : 'text-muted-foreground'">
                <span class="size-2 shrink-0 rounded-pill" :class="DOT[STATE_TONE[it.state]]" aria-hidden="true" />
                <span class="sr-only">{{ t('integrations.state') }} : </span>{{ it.stateLabel }}
              </p>
            </div>
            <div v-if="it.incident" class="mt-3 rounded-control border border-warning-border bg-warning-soft px-4 py-3 text-sm sm:ms-[3.25rem]">
              <p class="flex items-start gap-2 font-medium text-warning-foreground"><TriangleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span class="break-words">{{ it.incident.summary }}</span></p>
              <dl class="mt-2 grid gap-x-6 gap-y-1.5 text-foreground-secondary sm:grid-cols-2">
                <div v-if="it.incident.impact" class="min-w-0"><dt class="text-xs text-muted-foreground">{{ t('integrations.impact') }}</dt><dd class="break-words">{{ it.incident.impact }}</dd></div>
                <div v-if="it.incident.estimate" class="min-w-0"><dt class="text-xs text-muted-foreground">{{ t('integrations.estimate') }}</dt><dd class="break-words">{{ it.incident.estimate }}</dd></div>
                <div v-if="it.incident.queued" class="min-w-0"><dd class="break-words tabular-nums">{{ it.incident.queued }}</dd></div>
              </dl>
              <Button v-if="href(actions?.notify, rec(it))" as-child size="sm" variant="outline" class="mt-3"><component :is="ctx.Link" :to="href(actions?.notify, rec(it))"><Bell aria-hidden="true" />{{ t('integrations.notify') }}</component></Button>
            </div>
          </li>
        </ul>
      </div>
  </div>
  </section>
</template>
