<script setup lang="ts">
import { Plus, X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { ALLOCATION_CADENCES, ALLOCATION_EXPIRATIONS } from '~/console.constants';
import type { AllocationRow } from '~/console.types';

// Credits or a meter's quantity granted on a cadence: one row per allocation. Credits expire at
// the end of the period, never, or after some days; a meter's quantity does not expire.
const rows = defineModel<AllocationRow[]>({ required: true });
defineProps<{ refused: string[] }>();
const { t } = useI18n();

const remove = (index: number) => {
  rows.value = rows.value.filter((_, at) => at !== index);
};
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.3fr)_auto]"
      role="group"
      :aria-label="t('offerNew.allocations.row', { number: index + 1 })"
    >
      <Input
        v-model="row.unit"
        class="font-mono"
        autocomplete="off"
        spellcheck="false"
        list="allocation-units"
        :aria-label="t('offerNew.allocations.unit')"
        :aria-invalid="refused.includes(`allocation-${index}`) || undefined"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        class="sm:order-last"
        :aria-label="t('offerNew.allocations.remove', { number: index + 1 })"
        @click="remove(index)"
      >
        <X aria-hidden="true" />
      </Button>
      <Input
        v-model="row.amount"
        inputmode="numeric"
        autocomplete="off"
        placeholder="10000"
        :aria-label="t('offerNew.allocations.amount')"
        :aria-invalid="refused.includes(`allocation-${index}`) || undefined"
      />
      <select
        v-model="row.cadence"
        :class="fieldVariants()"
        :aria-label="t('offerNew.allocations.cadence')"
      >
        <option v-for="cadence in ALLOCATION_CADENCES" :key="cadence" :value="cadence">
          {{ t(`offerNew.allocations.cadences.${cadence}`) }}
        </option>
      </select>
      <div v-if="isCredits(row.unit)" class="flex items-center gap-2">
        <select
          v-model="row.expiration"
          :class="fieldVariants()"
          :aria-label="t('offerNew.allocations.expiration')"
        >
          <option
            v-for="expiration in ALLOCATION_EXPIRATIONS"
            :key="expiration"
            :value="expiration"
          >
            {{ t(`offerNew.allocations.expirations.${expiration}`) }}
          </option>
        </select>
        <Input
          v-if="row.expiration === 'after'"
          v-model="row.days"
          class="w-20 shrink-0"
          inputmode="numeric"
          autocomplete="off"
          :placeholder="t('offerNew.allocations.days')"
          :aria-label="t('offerNew.allocations.days')"
        />
      </div>
      <span v-else class="px-1 text-xs text-muted-foreground">
        {{ t('offerNew.allocations.meterNoExpiry') }}
      </span>
    </div>
    <datalist id="allocation-units">
      <option value="credits" />
      <option value="meter:" />
    </datalist>
    <Button
      type="button"
      variant="ghost"
      class="w-fit"
      @click="rows = [...rows, emptyAllocation()]"
    >
      <Plus aria-hidden="true" />{{ t('offerNew.allocations.add') }}
    </Button>
  </div>
</template>
