<script setup lang="ts">
import type { PricingRule } from '~/console.types';

// A pricing version's rules, read only: the meter, its conditions (« Any event » without), the
// credits per unit and the priority.
const props = defineProps<{ rules: PricingRule[]; label: string }>();
const { t, locale } = useI18n();
const sorted = computed(() => props.rules.toSorted(compareRules));
const credits = (rate: number) =>
  new Intl.NumberFormat(locale.value, { maximumFractionDigits: 6 }).format(rate);
</script>

<template>
  <div
    class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
    tabindex="0"
    role="region"
    :aria-label="label"
  >
    <table class="w-full min-w-180 text-left text-[13px] leading-normal">
      <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
        <tr class="h-9.5 border-b border-border">
          <th scope="col" class="w-44 pr-3 pl-4 font-medium">{{ t('pricing.meter') }}</th>
          <th scope="col" class="pr-3 font-medium">{{ t('pricing.when') }}</th>
          <th scope="col" class="w-36 pr-3 text-right font-medium">{{ t('pricing.rate') }}</th>
          <th scope="col" class="w-24 pr-4 text-right font-medium">{{ t('pricing.priority') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="rule in sorted"
          :key="ruleTarget(rule)"
          class="h-12 border-b border-border last:border-0"
        >
          <td class="pr-3 pl-4 font-mono">{{ rule.meter }}</td>
          <td class="py-2 pr-3">
            <ul v-if="Object.keys(rule.dimensions).length" class="flex flex-wrap gap-1.5">
              <li
                v-for="[key, value] in sortedDimensions(rule.dimensions)"
                :key="key"
                class="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs"
              >
                {{ key }} = {{ value }}
              </li>
            </ul>
            <span v-else class="text-xs text-muted-foreground">{{ t('pricing.anyEvent') }}</span>
          </td>
          <td class="pr-3 text-right font-semibold tabular-nums">{{ credits(rule.rate) }}</td>
          <td class="pr-4 text-right text-muted-foreground tabular-nums">{{ rule.priority }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
