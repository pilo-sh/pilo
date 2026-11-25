<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { OFFER_NAME_MAX_LENGTH } from '~/console.constants';
import type { CatalogOffer, OfferEditInput } from '~/console.types';

// The sheet changing an offer, over its page: its internal name, and its group while it was
// never sold. Its key and kind never change; what it gives changes with a new revision.
const props = defineProps<{ offer: CatalogOffer }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const { update } = useCatalogOffer(() => props.offer.key);
const { groups, refresh } = useCatalogOffers();
onMounted(() => void refresh());

const open = ref(true);
const name = ref(props.offer.name);
const group = ref(props.offer.group ?? '');
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);

async function submit() {
  error.value = undefined;
  const input: OfferEditInput = {};
  const trimmed = name.value.trim();
  if (!trimmed || trimmed.length > OFFER_NAME_MAX_LENGTH) {
    refused.value = ['name'];
    error.value = t('errors.invalid');
    return;
  }
  if (trimmed !== props.offer.name) {
    input.name = trimmed;
  }
  if ((group.value || null) !== props.offer.group) {
    input.groupKey = group.value || null;
  }
  if (!Object.keys(input).length) {
    emit('close');
    return;
  }
  pending.value = true;
  const answer = await update(input);
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.code === 'OFFER_IN_USE' ? ['group'] : answer.fields;
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && emit('close')">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-115"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 border-b border-border px-4.5 py-4">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{ t('offerEdit.title', { name: offer.name }) }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('offerEdit.lead') }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('offerEdit.close')"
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
          <dl class="grid grid-cols-2 gap-3 text-[13px]">
            <div class="flex flex-col gap-0.5">
              <dt class="text-xs text-muted-foreground">{{ t('offerNew.key') }}</dt>
              <dd class="font-mono">{{ offer.key }}</dd>
            </div>
            <div class="flex flex-col gap-0.5">
              <dt class="text-xs text-muted-foreground">{{ t('offerNew.kind') }}</dt>
              <dd>{{ t(`offers.kinds.${offer.kind}`) }}</dd>
            </div>
          </dl>
          <FormField
            id="offer-edit-name"
            v-slot="{ describedby }"
            :label="t('offerNew.name')"
            :hint="t('offerNew.nameHint')"
          >
            <Input
              id="offer-edit-name"
              v-model="name"
              :maxlength="OFFER_NAME_MAX_LENGTH"
              autocomplete="off"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('name') || undefined"
            />
          </FormField>
          <FormField
            id="offer-edit-group"
            v-slot="{ describedby }"
            :label="t('offerNew.group')"
            :hint="t('offerNew.groupHint')"
          >
            <select
              id="offer-edit-group"
              v-model="group"
              :class="fieldVariants()"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('group') || undefined"
            >
              <option value="">{{ t('offerNew.noGroup') }}</option>
              <option v-for="one in groups ?? []" :key="one.key" :value="one.key">
                {{ t(`offerNew.selections.${one.selection}`, { name: one.name }) }}
              </option>
            </select>
          </FormField>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-4.5 py-3">
          <Button type="button" variant="outline" @click="emit('close')">{{
            t('offerEdit.cancel')
          }}</Button>
          <Button type="submit" :disabled="pending">{{ t('offerEdit.save') }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
