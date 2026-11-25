<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { GROUP_KEY_PATTERN, GROUP_SELECTIONS, OFFER_NAME_MAX_LENGTH } from '~/console.constants';
import type { CatalogGroupSummary, GroupEditInput, GroupSelection } from '~/console.types';

// The sheet of a group, over the groups. A new one: its key and selection (both fixed) and its
// name. An existing one: its name and, for a one-at-a-time group, its default offer, the one an
// organization gets when it has none of the group (a recurring price of an offer of the group).
const props = defineProps<{ stored?: CatalogGroupSummary }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const { offers, create, update } = useCatalogGroups();
const priceLabel = usePriceLabel();

const open = ref(true);
const key = ref('');
const name = ref(props.stored?.name ?? '');
const selection = ref<GroupSelection>('SINGLE');
const fallback = ref(
  props.stored?.defaultOffer
    ? `${props.stored.defaultOffer.offerKey}:${props.stored.defaultOffer.priceId}`
    : '',
);
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
const choices = computed(() =>
  props.stored ? defaultOfferChoices(offers.value ?? [], props.stored) : [],
);

function problems(): string[] {
  const trimmed = name.value.trim();
  return [
    ...(props.stored || GROUP_KEY_PATTERN.test(key.value.trim()) ? [] : ['key']),
    ...(trimmed && trimmed.length <= OFFER_NAME_MAX_LENGTH ? [] : ['name']),
  ];
}

function changes(stored: CatalogGroupSummary): GroupEditInput {
  const input: GroupEditInput = {};
  if (name.value.trim() !== stored.name) {
    input.name = name.value.trim();
  }
  const chosen = choices.value.find((one) => one.value === fallback.value);
  const before = stored.defaultOffer
    ? `${stored.defaultOffer.offerKey}:${stored.defaultOffer.priceId}`
    : '';
  if (stored.selection === 'SINGLE' && fallback.value !== before) {
    input.defaultOffer = chosen ? { offerKey: chosen.offerKey, priceId: chosen.priceId } : null;
  }
  return input;
}

async function submit() {
  error.value = undefined;
  refused.value = problems();
  if (refused.value.length) {
    error.value = t('errors.invalid');
    return;
  }
  const input = props.stored ? changes(props.stored) : undefined;
  if (input && !Object.keys(input).length) {
    emit('close');
    return;
  }
  pending.value = true;
  const answer =
    props.stored && input
      ? await update(props.stored.key, input)
      : await create({
          key: key.value.trim(),
          name: name.value.trim(),
          selection: selection.value,
        });
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.code === 'OFFER_GROUP_KEY_TAKEN' ? ['key'] : answer.fields;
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
              {{ stored ? stored.name : t('groupSheet.newTitle') }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{
                stored
                  ? t('groupSheet.editLead', {
                      key: stored.key,
                      selection: t(`groups.selectionsLower.${stored.selection}`),
                    })
                  : t('groupSheet.newLead')
              }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('groupSheet.close')"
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
                <label for="group-key" class="text-xs leading-[1.4] font-medium">{{
                  t('groupSheet.key')
                }}</label>
                <Input
                  id="group-key"
                  v-model="key"
                  class="font-mono"
                  autocomplete="off"
                  autocapitalize="none"
                  spellcheck="false"
                  placeholder="plans"
                  aria-describedby="group-key-hint"
                  :aria-invalid="refused.includes('key') || undefined"
                />
              </div>
              <div class="flex flex-col gap-1.5">
                <label for="group-name" class="text-xs leading-[1.4] font-medium">{{
                  t('groupSheet.name')
                }}</label>
                <Input
                  id="group-name"
                  v-model="name"
                  :maxlength="OFFER_NAME_MAX_LENGTH"
                  autocomplete="off"
                  :aria-invalid="refused.includes('name') || undefined"
                />
              </div>
            </div>
            <p id="group-key-hint" class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('groupSheet.keyHint') }}
            </p>
          </div>
          <FormField v-else id="group-name" :label="t('groupSheet.name')">
            <Input
              id="group-name"
              v-model="name"
              :maxlength="OFFER_NAME_MAX_LENGTH"
              autocomplete="off"
              :aria-invalid="refused.includes('name') || undefined"
            />
          </FormField>

          <fieldset
            v-if="!stored"
            class="flex flex-col gap-2"
            aria-describedby="group-selection-hint"
          >
            <div>
              <legend class="mb-1 text-xs font-medium">{{ t('groupSheet.selection') }}</legend>
            </div>
            <label
              v-for="one in GROUP_SELECTIONS"
              :key="one"
              class="flex cursor-pointer gap-3 rounded-card border p-3.5 has-focus-visible:outline-2 has-focus-visible:outline-ring"
              :class="selection === one ? 'border-foreground' : 'border-border'"
            >
              <input
                v-model="selection"
                type="radio"
                name="group-selection"
                :value="one"
                class="mt-1 accent-foreground"
              />
              <span class="flex flex-col gap-0.5">
                <span class="text-[13px] font-semibold">{{ t(`groups.selections.${one}`) }}</span>
                <span class="text-xs leading-[1.45] text-muted-foreground">
                  {{ t(`groupSheet.selectionLeads.${one}`) }}
                </span>
              </span>
            </label>
            <p id="group-selection-hint" class="text-xs text-muted-foreground">
              {{ t('groupSheet.selectionHint') }}
            </p>
          </fieldset>
          <p v-if="!stored" class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('groupSheet.defaultLater') }}
          </p>

          <FormField
            v-if="stored?.selection === 'SINGLE'"
            id="group-default"
            v-slot="{ describedby }"
            :label="t('groups.defaultOffer')"
            :hint="t(choices.length ? 'groupSheet.defaultHint' : 'groupSheet.noChoice')"
          >
            <select
              id="group-default"
              v-model="fallback"
              :class="fieldVariants()"
              :disabled="!choices.length"
              :aria-describedby="describedby"
            >
              <option value="">{{ t('groupSheet.noDefault') }}</option>
              <option v-for="one in choices" :key="one.value" :value="one.value">
                {{ `${one.offerName} · ${priceLabel(one.price)}` }}
              </option>
            </select>
          </FormField>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
          <Button type="button" variant="outline" @click="emit('close')">{{
            t('groupSheet.cancel')
          }}</Button>
          <Button type="submit" :disabled="pending">
            {{ t(stored ? 'groupSheet.save' : 'groupSheet.create') }}
          </Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
