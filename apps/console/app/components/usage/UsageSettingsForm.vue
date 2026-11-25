<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import {
  DURATION_UNITS,
  RESERVATION_POLICIES,
  USAGE_UNIT_NAME_MAX_LENGTH,
} from '~/console.constants';
import type { DurationUnit, UsageSettings } from '~/console.types';

// How credits are named and spent: the unit name customers see, what a reservation asking for
// more than the balance meets (a refusal, or a debt up to a limit), and how long credits stay held
// for an operation in progress. One Save sends what changed; a read-only admin sees them.
const props = defineProps<{ settings: UsageSettings }>();
const { t } = useI18n();
const { session } = useAdminSession();
const { save } = useUsageSettings();

const editable = computed(() => roleAllows(session.value?.admin.role, 'usageSettingsEdit'));
const form = ref(usageSettingsForm(props.settings));
const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();
const refused = ref<string[]>([]);
const units = Object.keys(DURATION_UNITS) as DurationUnit[];
const unitLabel = (unit: DurationUnit, amount: string) =>
  t(`usageSettings.units.${unit}`, Number(amount) || 0);

async function submit() {
  status.value = undefined;
  refused.value = usageSettingsProblems(form.value);
  if (refused.value.length) {
    status.value = {
      ok: false,
      text: t(
        refused.value.includes('defaultOverMax')
          ? 'usageSettings.defaultOverMax'
          : 'errors.invalid',
      ),
    };
    return;
  }
  const changes = usageSettingsChanges(form.value, props.settings);
  if (!Object.keys(changes).length) {
    status.value = { ok: true, text: t('usageSettings.unchanged') };
    return;
  }
  pending.value = true;
  const answer = await save(changes);
  pending.value = false;
  status.value = answer.ok
    ? { ok: true, text: t('usageSettings.saved') }
    : { ok: false, text: t(errorKey(answer.code)) };
}
</script>

<template>
  <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
    <section
      class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-5"
      aria-labelledby="usage-credits"
    >
      <div class="flex flex-col gap-1">
        <h2 id="usage-credits" class="text-[13px] font-semibold">
          {{ t('usageSettings.credits.title') }}
        </h2>
        <p class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('usageSettings.credits.lead') }}
        </p>
      </div>
      <FormField id="usage-unit" :label="t('usageSettings.credits.unitName')">
        <Input
          id="usage-unit"
          v-model="form.unitName"
          :maxlength="USAGE_UNIT_NAME_MAX_LENGTH"
          autocomplete="off"
          :disabled="!editable"
          :aria-invalid="refused.includes('unitName') || undefined"
        />
      </FormField>
    </section>

    <section
      class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-5"
      aria-labelledby="usage-policy"
    >
      <div class="flex flex-col gap-1">
        <h2 id="usage-policy" class="text-[13px] font-semibold">
          {{ t('usageSettings.policy.title') }}
        </h2>
        <p class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('usageSettings.policy.lead') }}
        </p>
      </div>
      <div role="radiogroup" aria-labelledby="usage-policy" class="flex flex-col gap-3">
        <label
          v-for="policy in RESERVATION_POLICIES"
          :key="policy"
          class="flex gap-3 rounded-control border p-3.5"
          :class="[
            form.reservationPolicy === policy ? 'border-foreground' : 'border-border',
            editable ? 'cursor-pointer' : 'cursor-not-allowed',
          ]"
        >
          <input
            v-model="form.reservationPolicy"
            type="radio"
            name="usage-policy"
            :value="policy"
            :disabled="!editable"
            class="mt-0.5 size-4 accent-foreground"
            :aria-describedby="`usage-policy-${policy}`"
          />
          <span class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="text-[13px] font-semibold">{{
              t(`usageSettings.policy.${policy}.title`)
            }}</span>
            <span
              :id="`usage-policy-${policy}`"
              class="text-xs leading-[1.45] text-muted-foreground"
            >
              {{ t(`usageSettings.policy.${policy}.lead`) }}
            </span>
            <span
              v-if="policy === 'ALLOW_DEBT'"
              class="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground"
            >
              <span id="usage-debt-label">{{ t('usageSettings.policy.debtLimit') }}</span>
              <Input
                id="usage-debt"
                aria-labelledby="usage-debt-label"
                v-model="form.debtLimit"
                inputmode="decimal"
                autocomplete="off"
                class="h-8 w-28 tabular-nums"
                :disabled="!editable || form.reservationPolicy !== 'ALLOW_DEBT'"
                :aria-invalid="refused.includes('debtLimit') || undefined"
              />
              <span>{{ form.unitName.trim() || settings.unitName }}</span>
            </span>
          </span>
        </label>
      </div>
      <p class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('usageSettings.policy.after') }}
      </p>
    </section>

    <section
      class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-5"
      aria-labelledby="usage-reservations"
    >
      <div class="flex flex-col gap-1">
        <h2 id="usage-reservations" class="text-[13px] font-semibold">
          {{ t('usageSettings.reservations.title') }}
        </h2>
        <p class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('usageSettings.reservations.lead') }}
        </p>
      </div>
      <div class="grid gap-4 sm:grid-cols-2">
        <div
          v-for="field in ['defaultTtl', 'maxTtl'] as const"
          :key="field"
          class="flex flex-col gap-1.5"
        >
          <label :for="`usage-${field}`" class="text-xs font-medium">
            {{ t(`usageSettings.reservations.${field}`) }}
          </label>
          <div class="flex gap-2">
            <Input
              :id="`usage-${field}`"
              v-model="form[field].amount"
              inputmode="numeric"
              autocomplete="off"
              class="min-w-0 flex-1 tabular-nums"
              :disabled="!editable"
              aria-describedby="usage-ttl-hint"
              :aria-invalid="
                refused.includes(field) || refused.includes('defaultOverMax') || undefined
              "
            />
            <div class="w-28 shrink-0">
              <select
                v-model="form[field].unit"
                :class="fieldVariants()"
                :disabled="!editable"
                :aria-label="
                  t('usageSettings.reservations.unit', {
                    field: t(`usageSettings.reservations.${field}`),
                  })
                "
              >
                <option v-for="unit in units" :key="unit" :value="unit">
                  {{ unitLabel(unit, form[field].amount) }}
                </option>
              </select>
            </div>
          </div>
        </div>
      </div>
      <p id="usage-ttl-hint" class="text-xs text-muted-foreground">
        {{ t('usageSettings.reservations.hint') }}
      </p>
    </section>

    <div class="flex flex-wrap items-center justify-end gap-3">
      <p
        v-if="status"
        :role="status.ok ? 'status' : 'alert'"
        class="mr-auto text-xs leading-[1.45]"
        :class="status.ok ? 'text-muted-foreground' : 'text-destructive'"
      >
        {{ status.text }}
      </p>
      <Button v-if="editable" type="submit" :disabled="pending">{{
        t('usageSettings.save')
      }}</Button>
    </div>
  </form>
</template>
