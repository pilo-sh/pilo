<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { WEBHOOK_EVENTS_PAGE } from '~/console.constants';
import type { AttentionItem } from '~/console.types';

// What a running instance should look at: red when something fails, amber when it is to
// configure. The dot is never alone: the title says it.
defineProps<{ items: AttentionItem[] }>();
const { t } = useI18n();
const host = useBlockHost();

// The webhook inbox answers one page: a full page may hide more failures.
const shown = (count = 0) => (count >= WEBHOOK_EVENTS_PAGE ? `${WEBHOOK_EVENTS_PAGE}+` : count);
</script>

<template>
  <section
    class="overflow-hidden rounded-card border border-border bg-card"
    aria-labelledby="attention-title"
  >
    <header class="flex items-center gap-2 px-4 py-3">
      <h2 id="attention-title" class="text-[13px] leading-normal font-semibold">
        {{ t('attention.title') }}
      </h2>
      <span
        class="rounded-pill bg-muted px-2 text-xs leading-[1.45] text-muted-foreground tabular-nums"
      >
        {{ items.length }}
      </span>
    </header>
    <ul>
      <li
        v-for="item in items"
        :key="item.id"
        class="flex items-center gap-3 border-t border-border px-4 py-3"
      >
        <span
          class="size-1.5 shrink-0 rounded-pill"
          :class="item.tone === 'failing' ? 'bg-destructive' : 'bg-warning'"
          aria-hidden="true"
        />
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <p class="text-[13px] leading-normal font-semibold">
            {{ t(`attention.${item.id}.title`, { count: shown(item.count) }, item.count ?? 1) }}
          </p>
          <p class="text-xs leading-[1.45] text-muted-foreground">
            {{ t(`attention.${item.id}.description`) }}
          </p>
        </div>
        <Button v-if="host.href(item.action)" as-child size="sm" variant="outline">
          <NuxtLink :to="host.href(item.action)!">{{ t(`attention.${item.id}.action`) }}</NuxtLink>
        </Button>
      </li>
    </ul>
  </section>
</template>
