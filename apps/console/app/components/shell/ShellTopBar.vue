<script setup lang="ts">
import { Menu } from '@lucide/vue';
import type { Crumb } from '~/console.types';

// The top bar: the breadcrumb, never with the application's name. A page with a parent page
// starts at it (« Admins / Sam Rivera »); a page of a section or of the settings starts at its
// name (« Settings / Payments »); a page of its own shows its name alone. On a narrow screen it
// opens the menu drawer.
defineProps<{ mobile: boolean }>();
const emit = defineEmits<{ openMenu: [] }>();
const { t } = useI18n();
const page = useBreadcrumb();
const { current } = useConsoleNav();
const crumbs = computed<Crumb[]>(() => {
  const entry = current.value;
  const grouped = entry && (entry.section || entry.settings);
  return grouped && page.value.length === 1 && page.value[0]?.label !== entry.label
    ? [{ label: entry.label }, ...page.value]
    : page.value;
});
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
  </header>
</template>
