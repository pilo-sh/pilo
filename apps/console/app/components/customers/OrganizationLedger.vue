<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { LEDGER_KIND_TONES } from '~/console.constants';
import type { LedgerEntry } from '~/console.types';

// Every credit movement of an organization, most recent first: when, what kind, the signed amount,
// and the grant or usage event it comes from. Entries never change.
const props = defineProps<{
  entries: LedgerEntry[];
  more: boolean;
  loadOlder: () => Promise<void>;
}>();
const { t, locale } = useI18n();
const loading = ref(false);
const when = (at: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(at),
  );
const signed = (value: number) =>
  new Intl.NumberFormat(locale.value, {
    maximumFractionDigits: 6,
    signDisplay: 'exceptZero',
  }).format(value);

async function older() {
  loading.value = true;
  await props.loadOlder();
  loading.value = false;
}
</script>

<template>
  <section class="flex flex-col gap-4" aria-labelledby="ledger-lead">
    <p id="ledger-lead" class="text-[13px] text-muted-foreground">
      {{ t('organizationLedger.lead') }}
    </p>
    <div v-if="entries.length" class="overflow-x-auto rounded-card border border-border bg-card">
      <table class="w-full text-left text-[13px]">
        <thead class="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th class="px-3.5 py-2.5 font-normal">{{ t('organizationLedger.columns.date') }}</th>
            <th class="px-3.5 py-2.5 font-normal">
              {{ t('organizationLedger.columns.movement') }}
            </th>
            <th class="px-3.5 py-2.5 text-right font-normal">
              {{ t('organizationLedger.columns.credits') }}
            </th>
            <th class="px-3.5 py-2.5 font-normal">{{ t('organizationLedger.columns.source') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in entries" :key="entry.id" class="border-t border-border">
            <td class="px-3.5 py-3 whitespace-nowrap text-muted-foreground">
              {{ when(entry.createdAt) }}
            </td>
            <td class="px-3.5 py-3">
              <StatusPill
                :tone="LEDGER_KIND_TONES[entry.kind]"
                :label="t(`organizationLedger.kinds.${entry.kind}`)"
              />
            </td>
            <td
              class="px-3.5 py-3 text-right font-semibold whitespace-nowrap tabular-nums"
              :class="entry.credits > 0 ? 'text-success-foreground' : ''"
            >
              {{ signed(entry.credits) }}
            </td>
            <td class="max-w-80 px-3.5 py-3 font-mono text-xs text-muted-foreground">
              <span v-if="entry.grantId" class="block truncate" :title="entry.grantId">
                {{ t('organizationLedger.grant', { id: entry.grantId }) }}
              </span>
              <span
                v-else-if="entry.usageEventId"
                class="block truncate"
                :title="entry.usageEventId"
              >
                {{ t('organizationLedger.event', { id: entry.usageEventId }) }}
              </span>
              <span v-else>{{ t('organizationLedger.none') }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-[13px] text-muted-foreground">{{ t('organizationLedger.empty') }}</p>
    <div v-if="more" class="flex justify-center">
      <Button type="button" variant="outline" :disabled="loading" @click="older">
        {{ t('organizationLedger.older') }}
      </Button>
    </div>
  </section>
</template>
