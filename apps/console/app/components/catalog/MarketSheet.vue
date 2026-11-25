<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { CURRENCY_PATTERN, MARKET_KEY_PATTERN, OFFER_NAME_MAX_LENGTH } from '~/console.constants';
import type { CatalogMarket, MarketEditInput } from '~/console.types';

// The sheet of a market, over the markets. A new one: its key and currency (both fixed), its name
// and countries. An existing one: its name, its countries, and whether it is active. A country
// already in another active market is named before sending, as the API would refuse it.
const props = defineProps<{ stored?: CatalogMarket }>();
const emit = defineEmits<{ close: [] }>();
const { t, locale } = useI18n();
const { markets, create, update } = useCatalogMarkets();

const open = ref(true);
const key = ref('');
const name = ref(props.stored?.name ?? '');
const countries = ref<string[]>([...(props.stored?.countries ?? [])]);
const currency = ref('');
const active = ref(props.stored?.active ?? true);
const unknown = ref<string[]>([]);
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
const input = useTemplateRef<{ flush: () => void }>('countries');

const clashes = computed(() =>
  active.value ? countryClashes(countries.value, markets.value ?? [], props.stored?.key) : [],
);

function problems(): string[] {
  const trimmed = name.value.trim();
  return [
    ...(props.stored || MARKET_KEY_PATTERN.test(key.value.trim()) ? [] : ['key']),
    ...(trimmed && trimmed.length <= OFFER_NAME_MAX_LENGTH ? [] : ['name']),
    ...(unknown.value.length ? ['countries'] : []),
    ...(props.stored || CURRENCY_PATTERN.test(currency.value.trim().toUpperCase())
      ? []
      : ['currency']),
  ];
}

function changes(stored: CatalogMarket): MarketEditInput {
  const edit: MarketEditInput = {};
  if (name.value.trim() !== stored.name) {
    edit.name = name.value.trim();
  }
  if ([...countries.value].toSorted().join() !== [...stored.countries].toSorted().join()) {
    edit.countries = countries.value;
  }
  if (active.value !== stored.active) {
    edit.active = active.value;
  }
  return edit;
}

async function submit() {
  input.value?.flush();
  error.value = undefined;
  refused.value = problems();
  if (refused.value.length) {
    error.value = t(unknown.value.length ? 'marketSheet.unknown' : 'errors.invalid', {
      codes: unknown.value.join(', '),
    });
    return;
  }
  if (clashes.value.length) {
    return;
  }
  const edit = props.stored ? changes(props.stored) : undefined;
  if (edit && !Object.keys(edit).length) {
    emit('close');
    return;
  }
  pending.value = true;
  const answer =
    props.stored && edit
      ? await update(props.stored.key, edit)
      : await create({
          key: key.value.trim(),
          name: name.value.trim(),
          countries: countries.value,
          currency: currency.value.trim().toUpperCase(),
        });
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.code === 'MARKET_KEY_TAKEN' ? ['key'] : answer.fields;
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
              {{ stored ? stored.name : t('marketSheet.newTitle') }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{
                stored
                  ? t('marketSheet.editLead', { key: stored.key, currency: stored.currency })
                  : t('marketSheet.newLead')
              }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('marketSheet.close')"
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

          <div v-if="!stored" class="flex flex-col gap-1.5">
            <div class="grid grid-cols-2 gap-3">
              <div class="flex flex-col gap-1.5">
                <label for="market-key" class="text-xs leading-[1.4] font-medium">{{
                  t('marketSheet.key')
                }}</label>
                <Input
                  id="market-key"
                  v-model="key"
                  class="font-mono"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="UK"
                  aria-describedby="market-key-hint"
                  :aria-invalid="refused.includes('key') || undefined"
                />
              </div>
              <div class="flex flex-col gap-1.5">
                <label for="market-name" class="text-xs leading-[1.4] font-medium">{{
                  t('marketSheet.name')
                }}</label>
                <Input
                  id="market-name"
                  v-model="name"
                  :maxlength="OFFER_NAME_MAX_LENGTH"
                  autocomplete="off"
                  :aria-invalid="refused.includes('name') || undefined"
                />
              </div>
            </div>
            <p id="market-key-hint" class="text-xs text-muted-foreground">
              {{ t('marketSheet.keyHint') }}
            </p>
          </div>
          <FormField v-else id="market-name" :label="t('marketSheet.name')">
            <Input
              id="market-name"
              v-model="name"
              :maxlength="OFFER_NAME_MAX_LENGTH"
              autocomplete="off"
              :aria-invalid="refused.includes('name') || undefined"
            />
          </FormField>

          <div class="flex flex-col gap-1.5">
            <label for="market-countries" class="text-xs leading-[1.4] font-medium">{{
              t('marketSheet.countries')
            }}</label>
            <CountriesInput
              id="market-countries"
              ref="countries"
              v-model="countries"
              describedby="market-countries-hint"
              :invalid="refused.includes('countries') || clashes.length > 0"
              @unknown="(codes) => (unknown = codes)"
            />
            <p id="market-countries-hint" class="text-xs text-muted-foreground">
              {{ t('marketSheet.countriesHint') }}
            </p>
            <p
              v-for="clash in clashes"
              :key="clash.country"
              class="text-xs text-destructive"
              role="status"
            >
              {{
                t('marketSheet.clash', {
                  country: clash.country,
                  market: clash.market.name,
                  key: clash.market.key,
                })
              }}
            </p>
          </div>

          <FormField
            v-if="!stored"
            id="market-currency"
            v-slot="{ describedby }"
            :label="t('marketSheet.currency')"
            :hint="t('marketSheet.currencyHint')"
          >
            <Input
              id="market-currency"
              v-model="currency"
              class="font-mono uppercase"
              maxlength="3"
              autocomplete="off"
              spellcheck="false"
              placeholder="GBP"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('currency') || undefined"
            />
          </FormField>

          <div v-if="stored" class="flex items-start gap-3 border-t border-border pt-4.5">
            <ConsoleSwitch
              v-model="active"
              labelledby="market-active"
              describedby="market-active-hint"
            />
            <div class="flex flex-col gap-0.5">
              <p id="market-active" class="text-[13px] font-medium">
                {{ t('marketSheet.active') }}
              </p>
              <p id="market-active-hint" class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('marketSheet.activeHint') }}
              </p>
            </div>
          </div>
          <p v-if="stored" class="text-xs text-muted-foreground">
            {{ countries.map((code) => countryName(code, locale)).join(', ') }}
          </p>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
          <Button type="button" variant="outline" @click="emit('close')">{{
            t('marketSheet.cancel')
          }}</Button>
          <Button type="submit" :disabled="pending || clashes.length > 0">
            {{ t(stored ? 'marketSheet.save' : 'marketSheet.create') }}
          </Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
