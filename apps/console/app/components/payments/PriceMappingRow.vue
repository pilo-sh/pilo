<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import {
  EXTERNAL_PRICE_ID_MAX_LENGTH,
  PRICE_MATCH_FIELDS,
  STATUS_TONE_CLASSES,
} from '~/console.constants';
import type { PriceRow } from '~/console.types';

// One catalog price and its link to the provider's price. Owners and admins link it (typing the
// provider's price id), change or unlink it; the API refuses a provider price that says something
// else than the catalog price, and the row says on what.
const props = defineProps<{ row: PriceRow; editable: boolean; provider: string }>();
const { t, locale } = useI18n();
const { link, unlink } = usePriceMappings();

const editing = ref(false);
const value = ref('');
const pending = ref(false);
const error = ref<string>();
const input = useTemplateRef<{ $el: HTMLInputElement }>('input');
const tone = STATUS_TONE_CLASSES.warning;
const id = computed(() => `price-${props.row.price.id}`);

const amount = computed(() => {
  const { price } = props.row;
  const money = formatAmount(price, locale.value);
  if (price.type === 'one_time') {
    return t('payments.prices.once', { amount: money });
  }
  return price.intervalCount > 1
    ? t(`payments.prices.every.${price.interval}`, { amount: money, count: price.intervalCount })
    : t(`payments.prices.per.${price.interval}`, { amount: money });
});

async function start() {
  value.value = props.row.mapping?.externalPriceId ?? '';
  error.value = undefined;
  editing.value = true;
  await nextTick();
  input.value?.$el.focus();
}

async function save() {
  const externalId = value.value.trim();
  if (!externalId || externalId.length > EXTERNAL_PRICE_ID_MAX_LENGTH) {
    error.value = t('payments.prices.required');
    return;
  }
  pending.value = true;
  error.value = undefined;
  const answer = await link(props.row.price.id, externalId);
  pending.value = false;
  if (answer.ok) {
    editing.value = false;
    return;
  }
  if (answer.code === 'PRICE_MISMATCH') {
    const fields = PRICE_MATCH_FIELDS.filter((field) => answer.fields.includes(field)).map(
      (field) => t(`payments.prices.fields.${field}`),
    );
    error.value = t('payments.prices.mismatch', { fields: fields.join(', ') });
    return;
  }
  error.value = t(errorKey(answer.code), { provider: props.provider });
}

async function remove() {
  pending.value = true;
  error.value = undefined;
  const answer = await unlink(props.row.price.id);
  pending.value = false;
  if (!answer.ok) {
    error.value = t(errorKey(answer.code), { provider: props.provider });
  }
}
</script>

<template>
  <tr class="border-b border-border align-top last:border-0">
    <td class="py-3 pr-3 pl-4">
      <p class="font-semibold">{{ row.offerName }}</p>
      <p class="font-mono text-xs text-muted-foreground">{{ row.offerKey }}</p>
    </td>
    <td class="py-3 pr-3">
      <p class="font-semibold">{{ amount }}</p>
      <p class="text-xs text-muted-foreground">
        {{ row.marketName ?? t('payments.prices.defaultMarket') }}
      </p>
    </td>
    <td class="py-3 pr-3">
      <div v-if="editing" class="flex flex-col gap-1.5">
        <Input
          :id="id"
          ref="input"
          v-model="value"
          class="font-mono"
          autocomplete="off"
          spellcheck="false"
          :aria-label="t('payments.prices.externalId', { provider })"
          :aria-invalid="error ? true : undefined"
          :aria-describedby="error ? `${id}-error` : undefined"
          @keydown.enter.prevent="save"
          @keydown.esc.prevent="editing = false"
        />
        <p
          v-if="error"
          :id="`${id}-error`"
          role="alert"
          class="text-xs leading-[1.45] text-destructive"
        >
          {{ error }}
        </p>
      </div>
      <template v-else>
        <p v-if="row.mapping" class="pt-0.5 font-mono text-xs break-all">
          {{ row.mapping.externalPriceId }}
        </p>
        <span
          v-else
          class="inline-flex items-center gap-1.5 rounded-pill px-2 py-0.5 text-xs leading-[1.45] font-medium"
          :class="tone.pill"
        >
          <span class="size-1.5 rounded-pill" :class="tone.dot" />
          {{ t('payments.prices.notPayable') }}
        </span>
        <p v-if="error" role="alert" class="mt-1.5 text-xs leading-[1.45] text-destructive">
          {{ error }}
        </p>
      </template>
    </td>
    <td v-if="editable" class="py-2.5 pr-4">
      <div class="flex justify-end gap-1">
        <template v-if="editing">
          <Button type="button" variant="ghost" size="sm" @click="editing = false">
            {{ t('payments.prices.cancel') }}
          </Button>
          <Button type="button" size="sm" :disabled="pending" @click="save">
            {{ t('payments.prices.link') }}
          </Button>
        </template>
        <template v-else-if="row.mapping">
          <Button type="button" variant="ghost" size="sm" @click="start">
            {{ t('payments.prices.change') }}
          </Button>
          <Button type="button" variant="ghost" size="sm" :disabled="pending" @click="remove">
            {{ t('payments.prices.unlink') }}
          </Button>
        </template>
        <Button v-else type="button" variant="outline" size="sm" @click="start">
          {{ t('payments.prices.link') }}
        </Button>
      </div>
    </td>
  </tr>
</template>
