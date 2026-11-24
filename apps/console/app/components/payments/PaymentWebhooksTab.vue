<script setup lang="ts">
import {
  STATUS_TONE_CLASSES,
  WEBHOOK_EVENT_FILTERS,
  WEBHOOK_EVENT_TONES,
} from '~/console.constants';
import type { WebhookEventStatus } from '~/console.types';

// The Payments screen's webhooks tab: the provider's 100 most recent events, all or of one
// status. Failed ones are retried automatically; the tab says how many there are. Event contents
// are not kept and nothing is replayed from here.
const { t, locale } = useI18n();
const { events, failed, refresh, refreshFailed } = useWebhookEvents();

const filter = ref<WebhookEventStatus | 'ALL'>('ALL');
const load = () => refresh(filter.value === 'ALL' ? undefined : filter.value);
onMounted(() => void load());
watch(filter, () => {
  events.value = undefined;
  void Promise.all([load(), refreshFailed()]);
});

const when = (at: string) =>
  new Intl.DateTimeFormat(locale.value, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(at));
const tone = (status: WebhookEventStatus) => STATUS_TONE_CLASSES[WEBHOOK_EVENT_TONES[status]];
</script>

<template>
  <div class="flex w-full max-w-240 flex-col gap-5.5">
    <PaymentsHeader />

    <div
      v-if="failed"
      role="status"
      class="flex flex-col gap-0.5 rounded-card border border-destructive-border bg-destructive/5 px-3.5 py-3"
    >
      <p class="text-[13px] leading-normal font-semibold text-destructive">
        {{ t('payments.webhooks.failedTitle', { count: failed }, failed) }}
      </p>
      <p class="text-xs leading-[1.45] text-destructive">{{ t('payments.webhooks.failedLead') }}</p>
    </div>

    <div
      role="group"
      :aria-label="t('payments.webhooks.filter')"
      class="flex w-fit max-w-full flex-wrap gap-0.5 rounded-control bg-muted p-1"
    >
      <button
        v-for="status in WEBHOOK_EVENT_FILTERS"
        :key="status"
        type="button"
        class="focus-ring rounded-sm px-2.5 py-1 text-[13px] leading-normal"
        :class="
          filter === status
            ? 'bg-background font-medium text-foreground shadow-sm'
            : 'text-muted-foreground hover:text-foreground'
        "
        :aria-pressed="filter === status"
        @click="filter = status"
      >
        {{ t(`payments.webhooks.statuses.${status}`) }}
        <span v-if="status === 'FAILED' && failed" class="ml-0.5">{{ failed }}</span>
      </button>
    </div>

    <template v-if="events">
      <div
        v-if="events.length"
        class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
        tabindex="0"
        role="region"
        :aria-label="t('payments.tabs.webhooks')"
      >
        <table class="w-full min-w-200 text-left text-[13px] leading-normal">
          <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
            <tr class="h-9.5 border-b border-border">
              <th scope="col" class="w-36 pr-3 pl-4 font-medium">
                {{ t('payments.webhooks.received') }}
              </th>
              <th scope="col" class="w-64 pr-3 font-medium">{{ t('payments.webhooks.event') }}</th>
              <th scope="col" class="w-32 pr-3 font-medium">
                {{ t('payments.webhooks.status') }}
              </th>
              <th scope="col" class="w-20 pr-3 text-right font-medium">
                {{ t('payments.webhooks.attempts') }}
              </th>
              <th scope="col" class="pr-4 font-medium">{{ t('payments.webhooks.lastError') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="event in events"
              :key="event.id"
              class="h-14 border-b border-border last:border-0"
            >
              <td class="pr-3 pl-4 whitespace-nowrap text-muted-foreground">
                <time :datetime="event.receivedAt">{{ when(event.receivedAt) }}</time>
              </td>
              <td class="max-w-0 pr-3">
                <p class="truncate font-semibold">{{ event.type }}</p>
                <p class="truncate font-mono text-xs text-muted-foreground">
                  {{ event.externalEventId }}
                </p>
              </td>
              <td class="pr-3">
                <span
                  class="inline-flex items-center gap-1.5 rounded-pill px-2 py-0.5 text-xs leading-[1.45] font-medium"
                  :class="tone(event.status).pill"
                >
                  <span class="size-1.5 rounded-pill" :class="tone(event.status).dot" />
                  {{ t(`payments.webhooks.state.${event.status}`) }}
                </span>
              </td>
              <td class="pr-3 text-right tabular-nums">{{ event.attempts }}</td>
              <td
                class="max-w-0 truncate pr-4 text-muted-foreground"
                :title="event.lastError ?? ''"
              >
                {{ event.lastError ?? '—' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p
        v-else
        class="rounded-card border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground"
      >
        {{ t(filter === 'ALL' ? 'payments.webhooks.empty' : 'payments.webhooks.emptyFilter') }}
      </p>
      <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('payments.webhooks.note') }}</p>
    </template>
  </div>
</template>
