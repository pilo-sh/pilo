<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import {
  DESCRIPTION_MAX_LENGTH,
  MAX_HIGHLIGHTS,
  SHORT_DESCRIPTION_MAX_LENGTH,
  TRANSLATION_NAME_MAX_LENGTH,
} from '~/console.constants';
import type { CatalogOffer, CatalogRevision, TranslationForm } from '~/console.types';

// The sheet writing how a revision is described in one language, over the translations: the name
// customers read, a short description, a longer one and highlights (one per line). Editorial: a
// correction needs no new revision. An existing translation may be removed; customers then see
// the internal name.
const props = defineProps<{ offer: CatalogOffer; revision: CatalogRevision; code: string }>();
const emit = defineEmits<{ close: [] }>();
const { t, locale } = useI18n();
const { translate, untranslate } = useCatalogOffer(() => props.offer.key);

const stored = computed(() => props.revision.translations.find((one) => one.locale === props.code));
const open = ref(true);
const form = ref<TranslationForm>(translationForm(stored.value, props.offer.name));
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
const language = computed(() => languageName(props.code, locale.value));
// A text area: the field's look, its height set by its rows.
const area = (height: string) => `${fieldVariants()} h-auto ${height} resize-y py-2 leading-normal`;

async function submit() {
  error.value = undefined;
  const input = translationInput(form.value);
  refused.value = translationProblems(input);
  if (refused.value.length) {
    error.value = t('translationEdit.invalid', { max: MAX_HIGHLIGHTS });
    return;
  }
  pending.value = true;
  const answer = await translate(props.revision.number, props.code, input);
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.fields;
}

async function remove() {
  pending.value = true;
  error.value = undefined;
  const answer = await untranslate(props.revision.number, props.code);
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && emit('close')">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-125"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 border-b border-border px-4.5 py-4">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{
                t(stored ? 'translationEdit.editTitle' : 'translationEdit.newTitle', { language })
              }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('translationEdit.lead', { name: offer.name, number: revision.number }) }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('translationEdit.close')"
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
          <FormField
            id="translation-name"
            v-slot="{ describedby }"
            :label="t('offerNew.name')"
            :hint="t('translationEdit.nameHint')"
          >
            <Input
              id="translation-name"
              v-model="form.name"
              :lang="code"
              :maxlength="TRANSLATION_NAME_MAX_LENGTH"
              autocomplete="off"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('name') || undefined"
            />
          </FormField>
          <FormField
            id="translation-short"
            v-slot="{ describedby }"
            :label="t('offer.translations.shortDescription')"
            :hint="t('translationEdit.shortHint')"
          >
            <textarea
              id="translation-short"
              v-model="form.shortDescription"
              :lang="code"
              rows="2"
              :maxlength="SHORT_DESCRIPTION_MAX_LENGTH"
              :class="area('min-h-16')"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('shortDescription') || undefined"
            />
          </FormField>
          <FormField
            id="translation-description"
            v-slot="{ describedby }"
            :label="t('translationEdit.description')"
            :hint="t('translationEdit.descriptionHint')"
          >
            <textarea
              id="translation-description"
              v-model="form.description"
              :lang="code"
              rows="5"
              :maxlength="DESCRIPTION_MAX_LENGTH"
              :class="area('min-h-32')"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('description') || undefined"
            />
          </FormField>
          <FormField
            id="translation-highlights"
            v-slot="{ describedby }"
            :label="t('offer.translations.highlights')"
            :hint="t('translationEdit.highlightsHint', { max: MAX_HIGHLIGHTS })"
          >
            <textarea
              id="translation-highlights"
              v-model="form.highlights"
              :lang="code"
              rows="5"
              :class="area('min-h-28')"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('highlights') || undefined"
            />
          </FormField>
        </div>

        <footer class="flex items-center gap-2 border-t border-border px-4.5 py-3">
          <Button
            v-if="stored"
            type="button"
            variant="ghost"
            class="text-destructive hover:text-destructive"
            :disabled="pending"
            @click="remove"
          >
            {{ t('translationEdit.remove') }}
          </Button>
          <span class="flex-1" />
          <Button type="button" variant="outline" @click="emit('close')">{{
            t('translationEdit.cancel')
          }}</Button>
          <Button type="submit" :disabled="pending">{{ t('translationEdit.save') }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
