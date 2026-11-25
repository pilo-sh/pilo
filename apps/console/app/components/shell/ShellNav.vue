<script setup lang="ts">
import { PanelLeftClose, X } from '@lucide/vue';
import type { NavSection } from '~/console.types';

// The console's second navigation level (240 px): the section's title, then its submenu by group.
// The header's button collapses the menu, or closes it where it is a popover or a sheet.
defineProps<{ section: NavSection; dismiss: 'collapse' | 'close' }>();
const emit = defineEmits<{ dismiss: []; navigate: [] }>();
const { t } = useI18n();
const { matches } = useConsoleNav();
</script>

<template>
  <div class="flex h-full w-60 shrink-0 flex-col gap-4 bg-canvas px-3 pt-3.5 pb-3">
    <div class="flex items-center justify-between py-0.5 pl-2">
      <h2 class="text-base leading-[1.4] font-semibold tracking-[-0.16px] text-foreground">
        {{ section.label }}
      </h2>
      <button
        type="button"
        class="flex size-7 items-center justify-center rounded-field text-foreground-secondary outline-none hover:bg-accent focus-ring"
        :aria-label="dismiss === 'collapse' ? t('shell.collapseMenu') : t('shell.closeMenu')"
        @click="emit('dismiss')"
      >
        <PanelLeftClose v-if="dismiss === 'collapse'" class="size-4" aria-hidden="true" />
        <X v-else class="size-4" aria-hidden="true" />
      </button>
    </div>
    <nav class="flex flex-col gap-4" :aria-label="section.label">
      <div v-for="group in section.groups" :key="group.id" class="flex flex-col gap-0.5">
        <div v-if="group.label" class="pb-1 pl-2 text-xs leading-[1.45] text-muted-foreground">
          {{ group.label }}
        </div>
        <NuxtLink
          v-for="item in group.items"
          :key="item.id"
          :to="item.to"
          :aria-current="matches(item.to) ? 'page' : undefined"
          class="flex h-8 items-center gap-2.5 rounded-control px-2.5 text-[13px] outline-none focus-ring"
          :class="
            matches(item.to)
              ? 'bg-muted font-semibold text-foreground'
              : 'text-foreground-secondary hover:bg-accent hover:text-foreground'
          "
          @click="emit('navigate')"
        >
          <component
            :is="item.icon"
            class="size-3.75 shrink-0"
            :stroke-width="1.8"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
          <span
            v-if="item.attention"
            class="size-1.75 shrink-0 rounded-full"
            :class="item.attention.tone === 'failing' ? 'bg-destructive' : 'bg-warning'"
            :title="item.attention.label"
          >
            <span class="sr-only">{{ item.attention.label }}</span>
          </span>
          <span
            v-else-if="item.count !== undefined"
            class="shrink-0 font-mono text-[11px] text-muted-foreground"
          >
            {{ item.count }}
          </span>
        </NuxtLink>
      </div>
    </nav>
  </div>
</template>
