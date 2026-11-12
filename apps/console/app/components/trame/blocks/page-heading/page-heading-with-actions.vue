<script setup lang="ts">
import { Button } from '@/components/trame/ui/button'
import { useBlockContext, useLabels } from '@/components/trame/host/index.ts'
import { ChevronRight } from '@lucide/vue'
import { computed } from 'vue'
import type { MoodName } from '@/components/trame/core/define.ts'

export interface PageHeadingWithActionsProps {
  title: string
  lead?: string
  breadcrumb?: { label: string; action?: string; record?: Record<string, unknown>; url?: string }[]
  meta?: string[]
  actions?: {
    label: string
    action?: string
    record?: Record<string, unknown>
    url?: string
    emphasis?: 'primary' | 'secondary'
  }[]
  options?: { heading?: 'h1' | 'h2'; mood?: MoodName }
}

export type Target = { action?: string; record?: Record<string, unknown>; url?: string }

const LABELS = { 'nav.breadcrumb': ['Fil d’Ariane', 'Breadcrumb'] } as const

const hrefOf = (ctx: Pick<ReturnType<typeof useBlockContext>, 'href'>, t: Target) =>
  t.url ?? (t.action ? ctx.href(t.action, t.record) : null)

const props = defineProps<PageHeadingWithActionsProps>()
const ctx = useBlockContext()
const t = useLabels(LABELS)
const Heading = computed(() => props.options?.heading ?? 'h2')
</script>

<template>
  <section :class="options?.mood && `mood-${options.mood}`">
    <div class="mx-auto max-w-7xl px-5 py-8 sm:px-8 md:py-12">
      <nav v-if="breadcrumb?.length" :aria-label="t('nav.breadcrumb')" class="mb-4">
        <ol class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
          <li v-for="(b, i) in breadcrumb" :key="b.label + i" class="flex min-w-0 items-center gap-1.5">
            <ChevronRight v-if="i > 0" class="size-3.5 shrink-0" aria-hidden="true" />
            <component
              :is="ctx.Link"
              v-if="hrefOf(ctx, b) && i < breadcrumb.length - 1"
              :to="hrefOf(ctx, b)"
              class="focus-ring rounded-control underline-offset-4 hover:text-foreground hover:underline break-words"
              >{{ b.label }}</component
            >
            <span
              v-else
              class="break-words"
              :class="i === breadcrumb.length - 1 && 'text-foreground'"
              :aria-current="i === breadcrumb.length - 1 ? 'page' : undefined"
              >{{ b.label }}</span
            >
          </li>
        </ol>
      </nav>
      <div class="flex flex-col gap-6 md:flex-row md:items-end md:justify-between md:gap-10">
        <div class="min-w-0 max-w-3xl flex-1">
          <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <component :is="Heading" class="line-clamp-2 min-w-0 break-words text-balance text-display-md">{{ title }}</component>
          </div>
          <p v-if="lead" class="text-lead mt-3 text-muted-foreground">{{ lead }}</p>
          <ul v-if="meta?.length" class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <li
              v-for="m in meta"
              :key="m"
              class="break-words [&:not(:first-child)]:before:mr-4 [&:not(:first-child)]:before:content-['·']"
              >{{ m }}</li
            >
          </ul>
        </div>
        <div v-if="actions?.length" class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center md:justify-end">
          <template v-for="(a, i) in actions" :key="a.label">
            <Button
              v-if="hrefOf(ctx, a)"
              as-child
              :variant="(a.emphasis ?? (i === 0 ? 'primary' : 'secondary')) === 'primary' ? 'default' : 'outline'"
              class="w-full sm:w-auto"
            >
              <component :is="ctx.Link" :to="hrefOf(ctx, a)">{{ a.label }}</component>
            </Button>
          </template>
        </div>
      </div>
    </div>
  </section>
</template>
