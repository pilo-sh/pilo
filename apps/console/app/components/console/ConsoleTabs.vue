<script setup lang="ts">
import type { PageTab } from '~/console.types';

// A page's tabs, as links: a tab shows once its page exists (and the admin's role may open it),
// and the one of the current page is marked. One tab alone is not worth a bar.
const props = defineProps<{ tabs: readonly PageTab[]; prefix: string; label: string }>();
const { t } = useI18n();
const route = useRoute();
const host = useBlockHost();

const links = computed(() =>
  props.tabs.flatMap((tab) => {
    const to = host.href(tab.route);
    return to ? [{ id: tab.id, to, current: route.path === to }] : [];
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
        </NuxtLink>
      </li>
    </ul>
  </nav>
</template>
