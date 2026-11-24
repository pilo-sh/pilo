<script setup lang="ts">
import type { PageTab, TabCounts } from '~/console.types';

// A page's tabs, as links: a tab shows once its page exists (and the admin's role may open it),
// and the one of the current page (or the one named) is marked; a tab may show a count (failed events, say). One tab
// alone is not worth a bar.
const props = defineProps<{
  tabs: readonly PageTab[];
  prefix: string;
  label: string;
  counts?: TabCounts;
  // The tab to mark when the page is not a tab's own (a sheet over it, say).
  currentId?: string;
  // The record the tabs' routes are filled from (an offer's key, say).
  record?: Record<string, unknown>;
  // Counts are alerts (failed events) unless they are plain numbers.
  countTone?: 'danger' | 'muted';
}>();
const { t } = useI18n();
const route = useRoute();
const host = useBlockHost();

const links = computed(() =>
  props.tabs.flatMap((tab) => {
    const to = host.href(tab.route, props.record);
    return to
      ? [
          {
            id: tab.id,
            to,
            current: props.currentId ? tab.id === props.currentId : route.path === to,
          },
        ]
      : [];
  }),
);
</script>

<template>
  <nav v-if="links.length > 1" :aria-label="label" class="border-b border-border">
    <ul class="-mb-px flex gap-5">
      <li v-for="link in links" :key="link.id">
        <NuxtLink
          :to="link.to"
          :aria-current="link.current ? 'page' : undefined"
          class="focus-ring inline-flex h-9 items-center border-b-2 text-[13px] font-medium"
          :class="
            link.current
              ? 'border-foreground text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          "
        >
          {{ t(`${prefix}.${link.id}`) }}
          <span
            v-if="counts?.[link.id]"
            class="ml-1.5 text-[11px] leading-[1.6]"
            :class="
              countTone === 'muted'
                ? 'font-normal text-muted-foreground'
                : 'rounded-pill bg-destructive-soft px-1.5 font-medium text-destructive'
            "
          >
            {{ counts[link.id] }}
          </span>
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
