<script setup lang="ts">
import { Menu, PanelLeftOpen } from '@lucide/vue';

import type { Crumb } from '~/console.types';

// The top bar: the breadcrumb, from its root (the application's name; the section's on a narrow
// screen) to the page. On a narrow screen it opens the menu sheet and holds the account menu; with
// the submenu collapsed, it can expand it again.
const props = defineProps<{ root?: string; expandable: boolean; mobile: boolean }>();
const emit = defineEmits<{ expand: []; openMenu: [] }>();
const { t } = useI18n();
const page = useBreadcrumb();
const crumbs = computed<Crumb[]>(() =>
  props.root && props.root !== page.value[0]?.label
    ? [{ label: props.root }, ...page.value]
    : page.value,
);
</script>

<template>
  <header
    class="flex h-13 shrink-0 items-center gap-3 border-b border-border-soft bg-background px-4 lg:px-6"
  >
    <button
      v-if="mobile"
      type="button"
      class="-ml-1 flex size-8 items-center justify-center rounded-field text-foreground outline-none hover:bg-accent focus-ring"
      :aria-label="t('shell.openMenu')"
      @click="emit('openMenu')"
    >
      <Menu class="size-5" aria-hidden="true" />
    </button>
    <template v-else-if="expandable">
      <button
        type="button"
        class="-ml-2 flex size-7 items-center justify-center rounded-field text-foreground-secondary outline-none hover:bg-accent focus-ring"
        :aria-label="t('shell.expandMenu')"
        @click="emit('expand')"
      >
        <PanelLeftOpen class="size-4" aria-hidden="true" />
      </button>
      <span class="h-4 w-px bg-border" aria-hidden="true" />
    </template>
    <nav :aria-label="t('shell.breadcrumb')" class="min-w-0 flex-1">
      <ol class="flex min-w-0 items-center text-[13px] leading-normal">
        <li
          v-for="(crumb, index) in crumbs"
          :key="index"
          class="flex min-w-0 items-center"
          :aria-current="index === crumbs.length - 1 ? 'page' : undefined"
        >
          <span v-if="index > 0" class="px-2 text-faint" aria-hidden="true">/</span>
          <NuxtLink
            v-if="crumb.to && index < crumbs.length - 1"
            :to="crumb.to"
            class="truncate text-muted-foreground hover:text-foreground"
          >
            {{ crumb.label }}
          </NuxtLink>
          <span
            v-else
            class="truncate"
            :class="
              index === crumbs.length - 1
                ? 'font-semibold text-foreground'
                : 'text-muted-foreground'
            "
          >
            {{ crumb.label }}
          </span>
        </li>
      </ol>
    </nav>
    <ShellAccountMenu v-if="mobile" side="bottom" />
  </header>
</template>
