<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { CHANGE_TIMINGS, QUANTITY_MAX } from '~/console.constants';
import type {
  ApiOutcome,
  CatalogPrice,
  ChangeTiming,
  CommerceSaleInput,
  CommerceSheetMode,
  CustomerPurchase,
  CustomerSubscription,
  OrganizationCommerce,
  SubscriptionChangeInput,
} from '~/console.types';

// The sheet over an organization's commerce: subscribe it to an offer at an active recurring
// price, record a one-time purchase, or change a subscription (offer, price, quantity, and when).
// The current revision of the offer applies. An offer of a single-offer group the organization
// already holds is refused by the API; the sheet says so first, and offers to change the
// subscription holding it instead.
const props = defineProps<{
  mode: CommerceSheetMode;
  commerce: OrganizationCommerce;
  subscription?: CustomerSubscription;
  subscribe: (input: CommerceSaleInput) => Promise<ApiOutcome<CustomerSubscription>>;
  purchase: (input: CommerceSaleInput) => Promise<ApiOutcome<CustomerPurchase>>;
  change: (id: string, input: SubscriptionChangeInput) => Promise<ApiOutcome<CustomerSubscription>>;
}>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const priceLabel = usePriceLabel();
const { offers, groups, refresh: refreshOffers } = useCatalogOffers();
const { markets, refresh: refreshMarkets } = useCatalogMarkets();
onMounted(() => void Promise.all([refreshOffers(), refreshMarkets()]));

const open = ref(true);
const mode = ref(props.mode);
const changing = ref(props.subscription);
const offerKey = ref(props.subscription?.offer.key ?? '');
const priceId = ref(props.subscription?.price.id ?? '');
const quantity = ref(String(props.subscription?.quantity ?? 1));
const effective = ref<ChangeTiming | ''>('');
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);

const choices = computed(() => sellableOffers(offers.value ?? [], mode.value));
const offer = computed(() => offers.value?.find((one) => one.key === offerKey.value));
const prices = computed(() => sellablePrices(offer.value, mode.value));
const takesQuantity = computed(() => offer.value?.kind === 'add_on');
const holder = computed(() =>
  mode.value === 'change'
    ? undefined
    : groupHolder(offer.value, groups.value ?? [], offers.value ?? [], props.commerce),
);

// A new offer brings its own prices: the first one, unless the current one is among them.
watch(prices, (list) => {
  if (!list.some((price) => price.id === priceId.value)) {
    priceId.value = list[0]?.id ?? '';
  }
});

const marketName = (price: CatalogPrice) =>
  price.market === null
    ? t('commerceSheet.defaultMarket')
    : (markets.value?.find((market) => market.key === price.market)?.name ?? price.market);

function changeInstead() {
  if (!holder.value?.subscription) {
    return;
  }
  changing.value = holder.value.subscription;
  mode.value = 'change';
  error.value = undefined;
}

function problems(): string[] {
  const amount = Number(quantity.value.trim());
  return [
    ...(offer.value ? [] : ['offer']),
    ...(prices.value.some((price) => price.id === priceId.value) ? [] : ['price']),
    ...(!takesQuantity.value ||
    (/^\d+$/.test(quantity.value.trim()) && amount >= 1 && amount <= QUANTITY_MAX)
      ? []
      : ['quantity']),
  ];
}

async function submit() {
  error.value = undefined;
  refused.value = problems();
  if (refused.value.length || holder.value) {
    error.value = refused.value.length ? t('errors.invalid') : undefined;
    return;
  }
  const sale: CommerceSaleInput = {
    offerKey: offerKey.value,
    priceId: priceId.value,
    ...(takesQuantity.value ? { quantity: Number(quantity.value.trim()) } : {}),
  };
  pending.value = true;
  const answer =
    mode.value === 'subscribe'
      ? await props.subscribe(sale)
      : mode.value === 'purchase'
        ? await props.purchase(sale)
        : await props.change(changing.value?.id ?? '', {
            ...sale,
            ...(effective.value ? { effective: effective.value } : {}),
          });
  pending.value = false;
  if (answer.ok) {
    emit('close');
  } else {
    error.value = t(errorKey(answer.code));
  }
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
              {{
                mode === 'change'
                  ? t('commerceSheet.change.title', { name: changing?.offer.name })
                  : t(`commerceSheet.${mode}.title`)
              }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t(`commerceSheet.${mode}.lead`) }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('commerceSheet.close')"
            @click="emit('close')"
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-4">
          <FormField id="commerce-offer" :label="t('commerceSheet.offer')">
            <select
              id="commerce-offer"
              v-model="offerKey"
              :class="fieldVariants()"
              :aria-invalid="refused.includes('offer') || undefined"
            >
              <option value="" disabled>{{ t('commerceSheet.chooseOffer') }}</option>
              <option v-for="one in choices" :key="one.key" :value="one.key">
                {{ t('commerceSheet.offerOption', { name: one.name, key: one.key })
                }}{{ one.group ? ` · ${one.group}` : '' }}
              </option>
            </select>
          </FormField>

          <FormField
            id="commerce-price"
            v-slot="{ describedby }"
            :label="t('commerceSheet.price')"
            :hint="t(`commerceSheet.${mode === 'purchase' ? 'purchase' : 'subscribe'}.priceHint`)"
          >
            <select
              id="commerce-price"
              v-model="priceId"
              :class="fieldVariants()"
              :disabled="!prices.length"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('price') || undefined"
            >
              <option v-for="price in prices" :key="price.id" :value="price.id">
                {{ marketName(price) }} · {{ priceLabel(price) }}
              </option>
            </select>
          </FormField>

          <FormField
            v-if="takesQuantity"
            id="commerce-quantity"
            v-slot="{ describedby }"
            :label="t('commerceSheet.quantity')"
            :hint="t('commerceSheet.quantityHint', { max: QUANTITY_MAX.toLocaleString() })"
          >
            <Input
              id="commerce-quantity"
              v-model="quantity"
              inputmode="numeric"
              autocomplete="off"
              class="tabular-nums"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('quantity') || undefined"
            />
          </FormField>

          <FormField
            v-if="mode === 'change'"
            id="commerce-effective"
            v-slot="{ describedby }"
            :label="t('commerceSheet.change.when')"
            :hint="t('commerceSheet.change.whenHint')"
          >
            <select
              id="commerce-effective"
              v-model="effective"
              :class="fieldVariants()"
              :aria-describedby="describedby"
            >
              <option value="">{{ t('commerceSheet.change.policy') }}</option>
              <option v-for="timing in CHANGE_TIMINGS" :key="timing" :value="timing">
                {{ t(`commerceSheet.change.timings.${timing}`) }}
              </option>
            </select>
          </FormField>

          <div
            v-if="holder"
            role="alert"
            class="flex flex-col gap-1 rounded-control border border-destructive-border bg-destructive/5 px-3.5 py-3"
          >
            <p class="text-[13px] font-semibold text-destructive">
              {{ t('commerceSheet.held.title', { group: holder.group }) }}
            </p>
            <p class="text-xs leading-[1.45] text-destructive">
              {{
                holder.subscription
                  ? t('commerceSheet.held.change', { holder: holder.holder, offer: offer?.name })
                  : t('commerceSheet.held.purchase', { holder: holder.holder })
              }}
            </p>
            <button
              v-if="holder.subscription?.management === 'AUTONOMOUS'"
              type="button"
              class="mt-1 w-fit rounded-control text-xs font-medium text-destructive underline outline-none focus-ring"
              @click="changeInstead"
            >
              {{ t('commerceSheet.held.changeInstead', { holder: holder.holder }) }}
            </button>
          </div>
          <p
            v-if="error"
            role="alert"
            class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
          >
            {{ error }}
          </p>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
          <Button type="button" variant="outline" @click="emit('close')">
            {{ t('commerceSheet.cancel') }}
          </Button>
          <Button type="submit" :disabled="pending || !!holder">
            {{ t(`commerceSheet.${mode}.submit`) }}
          </Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
