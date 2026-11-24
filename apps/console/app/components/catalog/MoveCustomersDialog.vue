<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Checkbox } from '~/components/trame/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '~/components/trame/ui/dialog';
import { MIGRATION_TIMINGS } from '~/console.constants';
import type { CatalogOffer, MigrationResult, MigrationTiming } from '~/console.types';

// Moving the customers of earlier revisions to the current one, once confirmed: they get what it
// gives, their price does not change. Now (allocations adjust, credits already granted this period
// are not granted twice) or at the end of each period (one-time purchases stay on their revision).
// The API tells how many moved only once done.
const props = defineProps<{ offer: CatalogOffer; from: number }>();
const emit = defineEmits<{ close: [moved?: MigrationResult & { to: number }] }>();
const { t } = useI18n();
const { migrate } = useCatalogOffer(() => props.offer.key);

const to = computed(() => props.offer.currentRevision);
const earlier = computed(() =>
  props.offer.revisions
    .map((revision) => revision.number)
    .filter((number) => number !== to.value)
    .toSorted((a, b) => b - a),
);
const chosen = ref<number[]>([props.from]);
const timing = ref<MigrationTiming>('IMMEDIATE');
const pending = ref(false);
const error = ref<string>();

function pick(number: number, checked: boolean) {
  chosen.value = checked ? [...chosen.value, number] : chosen.value.filter((one) => one !== number);
}

async function confirm() {
  if (!chosen.value.length) {
    error.value = t('moveCustomers.noneChosen');
    return;
  }
  pending.value = true;
  error.value = undefined;
  const answer = await migrate(
    to.value,
    chosen.value.toSorted((a, b) => a - b),
    timing.value,
  );
  pending.value = false;
  if (answer.ok) {
    emit('close', { ...answer.data, to: to.value });
    return;
  }
  error.value = t(errorKey(answer.code));
}
</script>

<template>
  <Dialog :open="true" @update:open="(value) => !value && emit('close')">
    <DialogContent :show-close-button="false" class="max-w-125 gap-0 rounded-panel p-0">
      <div class="flex flex-col gap-4.5 p-6">
        <div class="flex flex-col gap-1">
          <DialogTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
            {{ t('moveCustomers.title', { number: to }) }}
          </DialogTitle>
          <DialogDescription class="text-[13px] leading-normal text-muted-foreground">
            {{ t('moveCustomers.lead', { number: to }) }}
          </DialogDescription>
        </div>
        <p v-if="error" role="alert" class="text-xs leading-[1.45] text-destructive">{{ error }}</p>

        <fieldset class="flex flex-col gap-2">
          <div>
            <legend class="mb-1 text-xs font-medium">{{ t('moveCustomers.from') }}</legend>
          </div>
          <label
            v-for="number in earlier"
            :key="number"
            class="flex items-center gap-2.5 text-[13px]"
          >
            <Checkbox
              :model-value="chosen.includes(number)"
              @update:model-value="(checked) => pick(number, checked === true)"
            />
            {{ t('offers.revisionNumber', { number }) }}
          </label>
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <div>
            <legend class="mb-1 text-xs font-medium">{{ t('moveCustomers.when') }}</legend>
          </div>
          <label
            v-for="one in MIGRATION_TIMINGS"
            :key="one"
            class="flex cursor-pointer gap-3 rounded-card border p-3.5 has-focus-visible:outline-2 has-focus-visible:outline-ring"
            :class="timing === one ? 'border-foreground' : 'border-border'"
          >
            <input
              v-model="timing"
              type="radio"
              name="move-timing"
              :value="one"
              class="mt-1 accent-foreground"
            />
            <span class="flex flex-col gap-0.5">
              <span class="text-[13px] font-semibold">{{
                t(`moveCustomers.timings.${one}.title`)
              }}</span>
              <span class="text-xs leading-[1.45] text-muted-foreground">
                {{ t(`moveCustomers.timings.${one}.lead`) }}
              </span>
            </span>
          </label>
        </fieldset>
        <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('moveCustomers.note') }}</p>
      </div>
      <div class="flex justify-end gap-2 border-t border-border px-6 py-3">
        <Button type="button" variant="outline" @click="emit('close')">{{
          t('moveCustomers.cancel')
        }}</Button>
        <Button type="button" :disabled="pending" @click="confirm">{{
          t('moveCustomers.submit')
        }}</Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
