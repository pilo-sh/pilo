<script setup lang="ts">
import { CircleAlert, X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { INTERVAL_COUNT_MAX, PRICE_INTERVALS, PRICE_TYPES } from '~/console.constants';
import type { CatalogMarketSummary, CatalogOffer, PriceForm } from '~/console.types';

// The sheet adding a price to an offer, over its prices: a market (or none, the default price),
// recurring or one time, the amount, the currency (the market's, or chosen for a default price)
// and how often it is billed. A price never changes afterwards. When an active price already has
// this market and cadence, the sheet says to withdraw it first, as the API would refuse it.
const props = defineProps<{ offer: CatalogOffer; markets: CatalogMarketSummary[] }>();
const emit = defineEmits<{ close: [] }>();
const { t, locale } = useI18n();
const { addPrice } = useCatalogOffer(() => props.offer.key);

const open = ref(true);
const form = ref<PriceForm>({
  market: '',
  type: 'recurring',
  amount: '',
  currency: props.offer.prices.find((price) => price.market === null)?.currency ?? '',
  intervalCount: '1',
  interval: 'month',
});
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);

const market = computed(() => props.markets.find((one) => one.key === form.value.market));
const input = computed(() => priceInput(form.value, props.markets));
const taken = computed(() => cadenceTaken(props.offer, input.value));
const cadence = (price: { type: string; interval: string | null; intervalCount: number }) => {
  if (price.type === 'one_time') {
    return t('offer.prices.once');
  }
  return price.intervalCount > 1
    ? t(`offer.prices.every.${price.interval}`, { count: price.intervalCount })
    : t(`offer.prices.per.${price.interval}`);
};

async function submit() {
  error.value = undefined;
  refused.value = priceProblems(input.value);
  if (refused.value.length) {
    error.value = t('errors.invalid');
    return;
  }
  if (taken.value) {
    return;
  }
  pending.value = true;
  const answer = await addPrice(input.value);
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.fields;
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && emit('close')">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-115"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 px-6 pt-6 pb-2">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{ t('priceNew.title') }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('priceNew.lead', { name: offer.name }) }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('priceNew.close')"
            @click="emit('close')"
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-4">
          <p
            v-if="error"
            role="alert"
            class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
          >
            {{ error }}
          </p>

          <FormField
            id="price-market"
            v-slot="{ describedby }"
            :label="t('priceNew.market')"
            :hint="t('priceNew.marketHint')"
          >
            <select
              id="price-market"
              v-model="form.market"
              :class="fieldVariants()"
              :aria-describedby="describedby"
            >
              <option value="">{{ t('priceNew.noMarket') }}</option>
              <option v-for="one in markets" :key="one.key" :value="one.key">
                {{ one.currency ? `${one.name} · ${one.currency}` : one.name }}
              </option>
            </select>
          </FormField>

          <div class="flex flex-col gap-1.5">
            <p id="price-type" class="text-xs leading-[1.4] font-medium">
              {{ t('priceNew.type') }}
            </p>
            <div
              role="radiogroup"
              aria-labelledby="price-type"
              class="grid grid-cols-2 gap-0.5 rounded-control bg-muted p-1"
            >
              <label
                v-for="type in PRICE_TYPES"
                :key="type"
                class="cursor-pointer rounded-sm py-1.5 text-center text-[13px] has-focus-visible:outline-2 has-focus-visible:outline-ring"
                :class="
                  form.type === type
                    ? 'bg-background font-medium text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                "
              >
                <input
                  v-model="form.type"
                  type="radio"
                  name="price-type"
                  class="sr-only"
                  :value="type"
                />
                {{ t(`priceNew.types.${type}`) }}
              </label>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <div class="grid grid-cols-[1fr_7.5rem] gap-3">
              <div class="flex flex-col gap-1.5">
                <label for="price-amount" class="text-xs leading-[1.4] font-medium">{{
                  t('priceNew.amount')
                }}</label>
                <Input
                  id="price-amount"
                  v-model="form.amount"
                  inputmode="decimal"
                  autocomplete="off"
                  placeholder="24.00"
                  aria-describedby="price-currency-hint"
                  :aria-invalid="refused.includes('amount') || undefined"
                />
              </div>
              <div class="flex flex-col gap-1.5">
                <label for="price-currency" class="text-xs leading-[1.4] font-medium">{{
                  t('priceNew.currency')
                }}</label>
                <Input
                  v-if="market"
                  id="price-currency"
                  :model-value="market.currency ?? ''"
                  class="font-mono"
                  disabled
                />
                <Input
                  v-else
                  id="price-currency"
                  v-model="form.currency"
                  class="font-mono uppercase"
                  maxlength="3"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="EUR"
                  :aria-invalid="refused.includes('currency') || undefined"
                />
              </div>
            </div>
            <p id="price-currency-hint" class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('priceNew.currencyHint') }}
            </p>
          </div>

          <div v-if="form.type === 'recurring'" class="flex flex-col gap-1.5">
            <p id="price-every" class="text-xs leading-[1.4] font-medium">
              {{ t('priceNew.every') }}
            </p>
            <div
              class="flex gap-2"
              role="group"
              aria-labelledby="price-every"
              aria-describedby="price-every-hint"
            >
              <Input
                v-model="form.intervalCount"
                class="w-16 shrink-0"
                inputmode="numeric"
                autocomplete="off"
                :aria-label="t('priceNew.count', { max: INTERVAL_COUNT_MAX })"
                :aria-invalid="refused.includes('intervalCount') || undefined"
              />
              <select
                v-model="form.interval"
                :class="fieldVariants()"
                :aria-label="t('priceNew.interval')"
              >
                <option v-for="interval in PRICE_INTERVALS" :key="interval" :value="interval">
                  {{ t(`priceNew.intervals.${interval}`) }}
                </option>
              </select>
            </div>
            <p id="price-every-hint" class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('priceNew.everyHint') }}
            </p>
          </div>

          <div v-if="taken" role="status" class="flex gap-3 rounded-card border border-border p-4">
            <CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div class="flex flex-col gap-1 text-[13px] leading-normal">
              <p class="font-semibold">
                {{
                  t('priceNew.taken.title', {
                    cadence: cadence(input).toLocaleLowerCase(locale),
                    market: market?.name ?? t('offer.prices.default').toLocaleLowerCase(locale),
                  })
                }}
              </p>
              <p class="text-muted-foreground">
                {{
                  t('priceNew.taken.lead', {
                    price: `${formatAmount(taken, locale)} ${cadence(taken)}`,
                  })
                }}
              </p>
            </div>
          </div>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
          <Button type="button" variant="outline" @click="emit('close')">{{
            t('priceNew.cancel')
          }}</Button>
          <Button type="submit" :disabled="pending || !!taken">{{ t('priceNew.add') }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
