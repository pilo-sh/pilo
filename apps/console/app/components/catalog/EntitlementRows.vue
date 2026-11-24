<script setup lang="ts">
import { Plus, X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { ENTITLEMENT_CHOICES, ENTITLEMENT_TYPES } from '~/console.constants';
import type { EntitlementRow } from '~/console.types';

// What an offer gives: one row per entitlement, a key with a limit (set, unlimited or increased)
// or a yes / no. A row refused is marked.
const rows = defineModel<EntitlementRow[]>({ required: true });
defineProps<{ refused: string[] }>();
const { t } = useI18n();

function retype(row: EntitlementRow, type: EntitlementRow['type']) {
  row.type = type;
  row.mode = 'SET';
  row.value = type === 'boolean' ? 'true' : '';
}
const remove = (index: number) => {
  rows.value = rows.value.filter((_, at) => at !== index);
};
</script>

<template>
  <div class="flex flex-col gap-2.5">
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_auto]"
      role="group"
      :aria-label="t('offerNew.entitlements.row', { number: index + 1 })"
    >
      <Input
        v-model="row.key"
        class="col-span-1 font-mono"
        autocomplete="off"
        spellcheck="false"
        :placeholder="t('offerNew.entitlements.keyPlaceholder')"
        :aria-label="t('offerNew.entitlements.key')"
        :aria-invalid="refused.includes(`entitlement-${index}`) || undefined"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        class="sm:order-last"
        :aria-label="t('offerNew.entitlements.remove', { number: index + 1 })"
        @click="remove(index)"
      >
        <X aria-hidden="true" />
      </Button>
      <select
        :value="row.type"
        :class="fieldVariants()"
        :aria-label="t('offerNew.entitlements.type')"
        @change="retype(row, ($event.target as HTMLSelectElement).value as EntitlementRow['type'])"
      >
        <option v-for="type in ENTITLEMENT_TYPES" :key="type" :value="type">
          {{ t(`offerNew.entitlements.types.${type}`) }}
        </option>
      </select>
      <select
        v-model="row.mode"
        :class="fieldVariants()"
        :disabled="row.type === 'boolean'"
        :aria-label="t('offerNew.entitlements.mode')"
      >
        <option v-for="mode in ENTITLEMENT_CHOICES" :key="mode" :value="mode">
          {{ t(`offerNew.entitlements.modes.${mode}`) }}
        </option>
      </select>
      <select
        v-if="row.type === 'boolean'"
        v-model="row.value"
        :class="fieldVariants()"
        :aria-label="t('offerNew.entitlements.value')"
      >
        <option value="true">{{ t('offerNew.entitlements.yes') }}</option>
        <option value="false">{{ t('offerNew.entitlements.no') }}</option>
      </select>
      <Input
        v-else-if="row.mode !== 'UNLIMITED'"
        v-model="row.value"
        inputmode="numeric"
        autocomplete="off"
        :placeholder="row.mode === 'INCREMENT' ? '+ 1' : '0'"
        :aria-label="t('offerNew.entitlements.value')"
        :aria-invalid="refused.includes(`entitlement-${index}`) || undefined"
      />
      <span v-else class="px-1 text-[13px] text-muted-foreground">∞</span>
    </div>
    <Button
      type="button"
      variant="ghost"
      class="w-fit"
      @click="rows = [...rows, emptyEntitlement()]"
    >
      <Plus aria-hidden="true" />{{ t('offerNew.entitlements.add') }}
    </Button>
  </div>
</template>
