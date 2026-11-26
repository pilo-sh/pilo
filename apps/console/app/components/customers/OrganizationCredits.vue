<script setup lang="ts">
import type { OrganizationCredits } from '~/console.types';

// An organization's credits: available (reservations not deducted), reserved and debt; the
// period's allowance and how much of it is used; and the quantities included per meter.
const props = defineProps<{ credits: OrganizationCredits }>();
const { t, locale } = useI18n();
const number = (value: number) =>
  new Intl.NumberFormat(locale.value, { maximumFractionDigits: 6 }).format(value);
const usedShare = computed(() =>
  props.credits.allowance > 0
    ? Math.min(100, (props.credits.used / props.credits.allowance) * 100)
    : 0,
);
const figures = computed(() => [
  { id: 'available', value: props.credits.available },
  { id: 'reserved', value: props.credits.reserved },
  { id: 'debt', value: props.credits.debt },
]);
</script>

<template>
  <div class="flex flex-col gap-8">
    <dl class="grid gap-3 sm:grid-cols-3">
      <div
        v-for="figure in figures"
        :key="figure.id"
        class="flex flex-col gap-1 rounded-card border border-border bg-card p-4"
      >
        <dt class="text-xs text-muted-foreground">
          {{ t(`organizationCredits.${figure.id}.title`) }}
        </dt>
        <dd class="text-2xl leading-[1.2] font-semibold tracking-[-0.02em] tabular-nums">
          {{ number(figure.value) }}
        </dd>
        <dd class="text-xs text-muted-foreground">
          {{ t(`organizationCredits.${figure.id}.lead`, { unit: credits.unitName }) }}
        </dd>
      </div>
    </dl>

    <section
      v-if="credits.period"
      class="flex flex-col gap-3 rounded-card border border-border bg-card p-4"
      aria-labelledby="credits-period"
    >
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="credits-period" class="text-[13px] font-semibold">
          {{
            t('organizationCredits.period', {
              period: periodLabel(credits.period.start, credits.period.end, locale),
            })
          }}
        </h2>
        <p class="text-xs text-muted-foreground tabular-nums">
          {{
            t('organizationCredits.used', {
              used: number(credits.used),
              allowance: number(credits.allowance),
            })
          }}
        </p>
      </div>
      <div
        class="h-1.5 overflow-hidden rounded-pill bg-muted"
        role="progressbar"
        :aria-valuenow="Math.round(usedShare)"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-labelledby="credits-period"
      >
        <div class="h-full rounded-pill bg-foreground" :style="{ width: `${usedShare}%` }" />
      </div>
      <p class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('organizationCredits.periodLead') }}
      </p>
    </section>
    <p v-else class="text-[13px] text-muted-foreground">{{ t('organizationCredits.noPeriod') }}</p>

    <section class="flex flex-col gap-3" aria-labelledby="credits-included">
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="credits-included" class="text-base font-semibold">
          {{ t('organizationCredits.included.title') }}
        </h2>
        <p class="text-xs text-muted-foreground">{{ t('organizationCredits.included.lead') }}</p>
      </div>
      <div
        v-if="credits.included.length"
        class="overflow-x-auto rounded-card border border-border bg-card"
      >
        <table class="w-full text-left text-[13px]">
          <thead class="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th class="px-3.5 py-2.5 font-normal">
                {{ t('organizationCredits.included.meter') }}
              </th>
              <th class="px-3.5 py-2.5 text-right font-normal">
                {{ t('organizationCredits.included.amount') }}
              </th>
              <th class="px-3.5 py-2.5 text-right font-normal">
                {{ t('organizationCredits.included.usedColumn') }}
              </th>
              <th class="px-3.5 py-2.5 text-right font-normal">
                {{ t('organizationCredits.included.remaining') }}
              </th>
              <th class="px-3.5 py-2.5 font-normal">
                {{ t('organizationCredits.included.period') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in credits.included" :key="row.meter" class="border-t border-border">
              <td class="px-3.5 py-3 font-mono text-xs">{{ row.meter }}</td>
              <td class="px-3.5 py-3 text-right tabular-nums">{{ number(row.amount) }}</td>
              <td class="px-3.5 py-3 text-right tabular-nums">{{ number(row.used) }}</td>
              <td class="px-3.5 py-3 text-right font-semibold tabular-nums">
                {{ number(row.remaining) }}
              </td>
              <td class="px-3.5 py-3 whitespace-nowrap text-muted-foreground">
                {{ periodLabel(row.periodStart, row.periodEnd, locale) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="text-[13px] text-muted-foreground">
        {{ t('organizationCredits.included.none') }}
      </p>
    </section>
  </div>
</template>
