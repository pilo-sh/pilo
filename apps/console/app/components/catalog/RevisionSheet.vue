<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Checkbox } from '~/components/trame/ui/checkbox';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import type { CatalogOffer, GrantsForm } from '~/console.types';

// The sheet publishing an offer's next revision, over its revisions: it starts from what the
// current one gives. New customers get it at once; existing ones keep theirs until moved. Each
// revision has its own translations: the current one's are copied unless unticked.
const props = defineProps<{ offer: CatalogOffer }>();
const emit = defineEmits<{ close: [published?: number] }>();
const { t } = useI18n();
const { publishRevision } = useCatalogOffer(() => props.offer.key);
const { offers, refresh: refreshOffers } = useCatalogOffers();
onMounted(() => void refreshOffers());

const current = computed(() =>
  props.offer.revisions.find((revision) => revision.number === props.offer.currentRevision),
);
const next = computed(
  () => Math.max(...props.offer.revisions.map((revision) => revision.number)) + 1,
);
const open = ref(true);
const form = ref<GrantsForm>(
  current.value ? grantsForm(current.value) : { entitlements: [], allocations: [] },
);
const copy = ref(true);
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
// A key keeps its type across the catalog, this offer's earlier revisions included.
const known = computed(() => knownEntitlementTypes(offers.value ?? [props.offer]));

async function submit() {
  error.value = undefined;
  refused.value = grantProblems(form.value, known.value);
  if (refused.value.length) {
    error.value = t('offerNew.grantsInvalid');
    return;
  }
  pending.value = true;
  const answer = await publishRevision(
    grantsInput(form.value),
    copy.value ? current.value : undefined,
  );
  pending.value = false;
  if (!answer.ok) {
    error.value = t(errorKey(answer.code));
    return;
  }
  if (answer.data.notCopied) {
    error.value = t(
      'revisionNew.notCopied',
      { count: answer.data.notCopied },
      answer.data.notCopied,
    );
    return;
  }
  emit('close', answer.data.revision.number);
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
              {{ t('revisionNew.title', { number: next }) }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('revisionNew.lead', { name: offer.name, current: offer.currentRevision }) }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('revisionNew.close')"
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

          <section class="flex flex-col gap-3" aria-labelledby="revision-entitlements">
            <div class="flex flex-col gap-1">
              <h3 id="revision-entitlements" class="text-[13px] leading-normal font-semibold">
                {{ t('offerNew.entitlements.title') }}
              </h3>
              <p class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('revisionNew.entitlementsLead') }}
              </p>
            </div>
            <EntitlementRows v-model="form.entitlements" :refused="refused" />
          </section>

          <section
            class="flex flex-col gap-3 border-t border-border pt-4.5"
            aria-labelledby="revision-allocations"
          >
            <div class="flex flex-col gap-1">
              <h3 id="revision-allocations" class="text-[13px] leading-normal font-semibold">
                {{ t('offerNew.allocations.title') }}
              </h3>
              <p class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('offerNew.allocations.lead') }}
              </p>
            </div>
            <AllocationRows v-model="form.allocations" :refused="refused" />
          </section>

          <label
            v-if="current?.translations.length"
            class="flex items-start gap-2.5 border-t border-border pt-4.5 text-[13px] leading-normal"
          >
            <Checkbox v-model="copy" class="mt-0.5" />
            <span class="flex flex-col gap-0.5">
              <span class="font-medium">
                {{ t('revisionNew.copy', { number: offer.currentRevision }) }}
              </span>
              <span class="text-xs text-muted-foreground">
                {{ current.translations.map((one) => one.locale).join(' · ') }}
              </span>
            </span>
          </label>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-4.5 py-3">
          <Button type="button" variant="outline" @click="emit('close')">{{
            t('revisionNew.cancel')
          }}</Button>
          <Button type="submit" :disabled="pending">{{
            t('revisionNew.publish', { number: next })
          }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
