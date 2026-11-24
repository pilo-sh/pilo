<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { OFFER_KINDS, OFFER_NAME_MAX_LENGTH } from '~/console.constants';
import type { CatalogGroupSummary, CatalogOffer, OfferForm } from '~/console.types';

// The sheet creating an offer, over the list: its key and kind (both fixed), its internal name,
// its group, and what its first revision gives (entitlements, allocations). The offer is live
// once created; its prices are added afterwards. Closing it goes back to the list.
const props = defineProps<{ offers: CatalogOffer[]; groups: CatalogGroupSummary[] }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const { create } = useCatalogOffers();

const open = ref(true);
const form = ref<OfferForm>({
  key: '',
  name: '',
  kind: 'plan',
  group: '',
  entitlements: [],
  allocations: [],
});
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
const known = computed(() => knownEntitlementTypes(props.offers));

async function submit() {
  error.value = undefined;
  refused.value = offerProblems(form.value, known.value);
  if (refused.value.length) {
    error.value = t(
      refused.value.some(
        (field) => field.startsWith('entitlement') || field.startsWith('allocation'),
      )
        ? 'offerNew.grantsInvalid'
        : 'errors.invalid',
    );
    return;
  }
  pending.value = true;
  const answer = await create(offerInput(form.value));
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.code === 'OFFER_KEY_TAKEN' ? ['key'] : answer.fields;
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && emit('close')">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-145"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 border-b border-border px-4.5 py-4">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{ t('offerNew.title') }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('offerNew.lead') }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('offerNew.close')"
            @click="emit('close')"
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto p-4.5">
          <p
            v-if="error"
            role="alert"
            class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
          >
            {{ error }}
          </p>

          <div class="grid gap-4 sm:grid-cols-2">
            <FormField
              id="offer-key"
              v-slot="{ describedby }"
              :label="t('offerNew.key')"
              :hint="t('offerNew.keyHint')"
            >
              <Input
                id="offer-key"
                v-model="form.key"
                class="font-mono"
                autocomplete="off"
                autocapitalize="characters"
                spellcheck="false"
                placeholder="BUSINESS"
                :aria-describedby="describedby"
                :aria-invalid="refused.includes('key') || undefined"
              />
            </FormField>
            <FormField
              id="offer-name"
              v-slot="{ describedby }"
              :label="t('offerNew.name')"
              :hint="t('offerNew.nameHint')"
            >
              <Input
                id="offer-name"
                v-model="form.name"
                :maxlength="OFFER_NAME_MAX_LENGTH"
                autocomplete="off"
                :aria-describedby="describedby"
                :aria-invalid="refused.includes('name') || undefined"
              />
            </FormField>
          </div>

          <div class="flex flex-col gap-1.5">
            <p id="offer-kind" class="text-xs leading-[1.4] font-medium">
              {{ t('offerNew.kind') }}
            </p>
            <div
              role="radiogroup"
              aria-labelledby="offer-kind"
              aria-describedby="offer-kind-hint"
              class="grid grid-cols-3 gap-0.5 rounded-control bg-muted p-1"
            >
              <label
                v-for="kind in OFFER_KINDS"
                :key="kind"
                class="cursor-pointer rounded-sm py-1.5 text-center text-[13px] has-focus-visible:outline-2 has-focus-visible:outline-ring"
                :class="
                  form.kind === kind
                    ? 'bg-background font-medium text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                "
              >
                <input
                  v-model="form.kind"
                  type="radio"
                  name="offer-kind"
                  class="sr-only"
                  :value="kind"
                />
                {{ t(`offers.kinds.${kind}`) }}
              </label>
            </div>
            <p id="offer-kind-hint" class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('offerNew.kindHint') }}
            </p>
          </div>

          <FormField
            id="offer-group"
            v-slot="{ describedby }"
            :label="t('offerNew.group')"
            :hint="t('offerNew.groupHint')"
          >
            <select
              id="offer-group"
              v-model="form.group"
              :class="fieldVariants()"
              :aria-describedby="describedby"
            >
              <option value="">{{ t('offerNew.noGroup') }}</option>
              <option v-for="group in groups" :key="group.key" :value="group.key">
                {{ t(`offerNew.selections.${group.selection}`, { name: group.name }) }}
              </option>
            </select>
          </FormField>

          <section
            class="flex flex-col gap-3 border-t border-border pt-4.5"
            aria-labelledby="offer-entitlements"
          >
            <div class="flex flex-col gap-1">
              <h3 id="offer-entitlements" class="text-[13px] leading-normal font-semibold">
                {{ t('offerNew.entitlements.title') }}
              </h3>
              <p class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('offerNew.entitlements.lead') }}
              </p>
            </div>
            <EntitlementRows v-model="form.entitlements" :refused="refused" />
          </section>

          <section class="flex flex-col gap-3" aria-labelledby="offer-allocations">
            <div class="flex flex-col gap-1">
              <h3 id="offer-allocations" class="text-[13px] leading-normal font-semibold">
                {{ t('offerNew.allocations.title') }}
              </h3>
              <p class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('offerNew.allocations.lead') }}
              </p>
            </div>
            <AllocationRows v-model="form.allocations" :refused="refused" />
          </section>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-4.5 py-3">
          <Button type="button" variant="outline" @click="emit('close')">
            {{ t('offerNew.cancel') }}
          </Button>
          <Button type="submit" :disabled="pending">{{ t('offerNew.create') }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
