<script setup lang="ts">
import { Plus, X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { CONSOLE_ROUTES, MAX_RULES_PER_VERSION } from '~/console.constants';
import type { PricingRule } from '~/console.types';

// The rules of the next pricing version, starting from the one in force: a meter, its
// conditions, the credits per unit and a priority per rule. A changed rate is shown on its row;
// publishing sends all the rules, once the changes are read and confirmed. Rules the API would
// refuse are marked before.
const { t, locale } = useI18n();
const { versions } = usePricingVersions();
const { meters } = useUsageMeters();

const current = computed(() => versions.value?.[0]);
const next = computed(() => (current.value?.number ?? 0) + 1);
const rows = ref((current.value?.rules ?? []).toSorted(compareRules).map((rule) => ruleForm(rule)));
const checked = ref(false);
const confirming = ref(false);

const inputs = computed(() =>
  rows.value.flatMap((row) => {
    const rule = ruleInput(row);
    return rule && row.meter ? [rule] : [];
  }),
);
const changes = computed(() => pricingChanges(current.value?.rules ?? [], inputs.value));
const ties = computed(() => ruleTies(rows.value));
const tied = computed(() => new Set(ties.value.flat()));
const problems = (uid: number) => {
  const row = rows.value.find((one) => one.uid === uid);
  return checked.value && row ? ruleProblems(row) : [];
};
const invalid = computed(
  () => rows.value.some((row) => ruleProblems(row).length) || ties.value.length > 0,
);
const before = (row: (typeof rows.value)[number]) =>
  current.value?.rules.find((rule) => {
    const input = ruleInput(row);
    return input && ruleTarget(rule) === ruleTarget(input);
  });
const changedRate = (row: (typeof rows.value)[number]) => {
  const from = before(row);
  const input = ruleInput(row);
  return from && input && from.rate !== input.rate
    ? { from: from.rate, to: input.rate }
    : undefined;
};
const credits = (rate: number) =>
  new Intl.NumberFormat(locale.value, { maximumFractionDigits: 6 }).format(rate);
const meterChoices = computed(() => meters.value ?? []);

function addRule() {
  rows.value = [...rows.value, ruleForm()];
}
function removeRule(uid: number) {
  rows.value = rows.value.filter((row) => row.uid !== uid);
}
function review() {
  checked.value = true;
  if (!invalid.value && changes.value.length) {
    confirming.value = true;
  }
}
const leave = () => navigateTo(CONSOLE_ROUTES.pricing);
</script>

<template>
  <div class="flex w-full max-w-270 flex-col gap-5.5">
    <ConsolePageHeader
      :title="t('pricingEditor.title')"
      :lead="
        current
          ? t('pricingEditor.lead', { current: current.number, next })
          : t('pricingEditor.leadFirst', { next })
      "
    />

    <div class="overflow-x-auto rounded-card border border-border bg-card">
      <table class="w-full min-w-220 text-left text-[13px] leading-normal">
        <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
          <tr class="h-9.5 border-b border-border">
            <th scope="col" class="w-48 pr-3 pl-4 font-medium">{{ t('pricing.meter') }}</th>
            <th scope="col" class="pr-3 font-medium">{{ t('pricing.when') }}</th>
            <th scope="col" class="w-36 pr-3 font-medium">{{ t('pricing.rate') }}</th>
            <th scope="col" class="w-24 pr-3 font-medium">{{ t('pricing.priority') }}</th>
            <th scope="col" class="w-12 pr-4">
              <span class="sr-only">{{ t('pricingEditor.remove') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, index) in rows"
            :key="row.uid"
            class="border-b border-border"
            :class="tied.has(row.uid) ? 'bg-destructive/5' : ''"
          >
            <td class="py-2 pr-3 pl-4 align-top">
              <select
                v-model="row.meter"
                :class="fieldVariants({ class: 'font-mono' })"
                :aria-label="t('pricingEditor.meterRow', { row: index + 1 })"
                :aria-invalid="problems(row.uid).includes('meter') || undefined"
              >
                <option value="" disabled>{{ t('pricingEditor.chooseMeter') }}</option>
                <option v-for="meter in meterChoices" :key="meter.key" :value="meter.key">
                  {{ meter.key }}{{ meter.active ? '' : ` (${t('meters.inactive')})` }}
                </option>
              </select>
            </td>
            <td class="py-2 pr-3 align-middle">
              <div class="flex flex-wrap items-center gap-2">
                <RuleConditions :rule="row" :index="index" />
                <span
                  v-if="changedRate(row)"
                  class="rounded-sm bg-warning-soft px-1.5 py-0.5 text-xs text-warning-foreground"
                >
                  {{
                    t('pricingEditor.changed', {
                      from: credits(changedRate(row)!.from),
                      to: credits(changedRate(row)!.to),
                    })
                  }}
                </span>
                <span
                  v-else-if="row.meter && ruleInput(row) && !before(row)"
                  class="rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
                >
                  {{ t('pricingEditor.new') }}
                </span>
              </div>
            </td>
            <td class="py-2 pr-3 align-top">
              <Input
                v-model="row.rate"
                inputmode="decimal"
                autocomplete="off"
                class="tabular-nums"
                placeholder="0.01"
                :aria-label="t('pricingEditor.rateRow', { row: index + 1 })"
                :aria-invalid="problems(row.uid).includes('rate') || undefined"
              />
            </td>
            <td class="py-2 pr-3 align-top">
              <Input
                v-model="row.priority"
                inputmode="numeric"
                autocomplete="off"
                class="tabular-nums"
                :aria-label="t('pricingEditor.priorityRow', { row: index + 1 })"
                :aria-invalid="problems(row.uid).includes('priority') || undefined"
              />
            </td>
            <td class="py-2 pr-4 text-right align-top">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                class="mt-1"
                :aria-label="t('pricingEditor.removeRow', { row: index + 1 })"
                @click="removeRule(row.uid)"
              >
                <X aria-hidden="true" />
              </Button>
            </td>
          </tr>
          <tr>
            <td colspan="5" class="px-4 py-2.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                :disabled="rows.length >= MAX_RULES_PER_VERSION"
                @click="addRule"
              >
                <Plus aria-hidden="true" />{{ t('pricingEditor.addRule') }}
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="flex flex-wrap items-start justify-end gap-3">
      <div class="flex min-w-60 flex-1 flex-col gap-1 text-xs">
        <p class="text-muted-foreground" role="status">
          {{
            current
              ? t(
                  'pricingEditor.changes',
                  { count: changes.length, current: current.number },
                  changes.length,
                )
              : t('pricingEditor.rulesCount', { count: inputs.length }, inputs.length)
          }}
          · {{ t('pricingEditor.tieRule') }}
        </p>
        <p v-if="ties.length" class="text-destructive" role="alert">
          {{ t('pricingEditor.ties', { count: ties.length }, ties.length) }}
        </p>
        <p v-else-if="checked && invalid" class="text-destructive" role="alert">
          {{ t('errors.invalid') }}
        </p>
      </div>
      <div class="flex shrink-0 gap-2">
        <Button type="button" variant="outline" @click="leave">{{
          t('pricingEditor.cancel')
        }}</Button>
        <Button type="button" :disabled="!changes.length" @click="review">
          {{ t('pricingEditor.publish', { number: next }) }}
        </Button>
      </div>
    </div>

    <PublishPricingDialog
      v-if="confirming"
      :number="next"
      :rules="inputs"
      :changes="changes"
      @close="confirming = false"
      @published="leave"
    />
  </div>
</template>
