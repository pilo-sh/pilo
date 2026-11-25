<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import {
  SOURCE_KEY_PATTERN,
  SOURCE_NAME_MAX_LENGTH,
  USAGE_REPORT_SCOPE,
} from '~/console.constants';
import type { SourceEditInput, UsageSource } from '~/console.types';

// The sheet of a source, over the sources. A new one: its key (fixed) and name. An existing one:
// its name and whether it is active (saved together), and the API keys it reports with: linking
// or withdrawing a key takes effect at once. Only active keys allowed to report usage, and not
// reporting for another source, can be linked.
const props = defineProps<{ stored?: UsageSource }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const host = useBlockHost();
const { sources, create, update, link, unlink } = useUsageSources();
const { apiKeys } = useApiKeys();

const open = ref(true);
const key = ref('');
const name = ref(props.stored?.displayName ?? '');
const active = ref(props.stored?.active ?? true);
const chosen = ref('');
const pending = ref(false);
const keyPending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);

// The source as kept, so linked keys follow what the API answered.
const current = computed(() => sources.value?.find((one) => one.key === props.stored?.key));
const linked = computed(() => sourceKeys(current.value?.credentials ?? [], apiKeys.value ?? []));
const choices = computed(() =>
  linkableKeys(
    apiKeys.value ?? [],
    new Set((sources.value ?? []).flatMap((one) => one.credentials)),
  ),
);
const apiKeysPage = computed(() => host.href('apiKeys'));

function problems(): string[] {
  const trimmed = name.value.trim();
  return [
    ...(props.stored || SOURCE_KEY_PATTERN.test(key.value.trim()) ? [] : ['key']),
    ...(trimmed && trimmed.length <= SOURCE_NAME_MAX_LENGTH ? [] : ['displayName']),
  ];
}

function changes(stored: UsageSource): SourceEditInput {
  const edit: SourceEditInput = {};
  if (name.value.trim() !== stored.displayName) {
    edit.displayName = name.value.trim();
  }
  if (active.value !== stored.active) {
    edit.active = active.value;
  }
  return edit;
}

async function submit() {
  error.value = undefined;
  refused.value = problems();
  if (refused.value.length) {
    error.value = t('errors.invalid');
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
      : await create({ key: key.value.trim(), displayName: name.value.trim() });
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.code === 'USAGE_SOURCE_KEY_TAKEN' ? ['key'] : answer.fields;
}

async function linkKey() {
  if (!props.stored || !chosen.value) {
    return;
  }
  error.value = undefined;
  keyPending.value = true;
  const answer = await link(props.stored.key, chosen.value);
  keyPending.value = false;
  if (answer.ok) {
    chosen.value = '';
  } else {
    error.value = t(errorKey(answer.code));
  }
}

async function withdraw(apiKeyId: string) {
  if (!props.stored) {
    return;
  }
  error.value = undefined;
  keyPending.value = true;
  const answer = await unlink(props.stored.key, apiKeyId);
  keyPending.value = false;
  if (!answer.ok) {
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
            <SheetTitle
              class="text-base leading-[1.4] font-semibold tracking-[-0.01em] break-words"
            >
              {{ stored ? stored.displayName : t('sourceSheet.newTitle') }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{
                stored ? t('sourceSheet.editLead', { key: stored.key }) : t('sourceSheet.newLead')
              }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('sourceSheet.close')"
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
            v-if="!stored"
            id="source-key"
            v-slot="{ describedby }"
            :label="t('sourceSheet.key')"
            :hint="t('sourceSheet.keyHint')"
          >
            <Input
              id="source-key"
              v-model="key"
              class="font-mono"
              maxlength="50"
              autocomplete="off"
              spellcheck="false"
              placeholder="app"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('key') || undefined"
            />
          </FormField>
          <FormField id="source-name" v-slot="{ describedby }" :label="t('sourceSheet.name')">
            <Input
              id="source-name"
              v-model="name"
              :maxlength="SOURCE_NAME_MAX_LENGTH"
              autocomplete="off"
              :placeholder="t('sourceSheet.namePlaceholder')"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('displayName') || undefined"
            />
          </FormField>

          <div v-if="stored" class="flex items-start gap-3">
            <ConsoleSwitch
              v-model="active"
              labelledby="source-active"
              describedby="source-active-hint"
            />
            <div class="flex flex-col gap-0.5">
              <p id="source-active" class="text-[13px] font-medium">
                {{ t('sourceSheet.active') }}
              </p>
              <p id="source-active-hint" class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('sourceSheet.activeHint') }}
              </p>
            </div>
          </div>

          <section
            v-if="stored"
            class="flex flex-col gap-3 border-t border-border pt-4.5"
            aria-labelledby="source-keys"
          >
            <div class="flex flex-col gap-0.5">
              <h3 id="source-keys" class="text-[13px] font-semibold">
                {{ t('sourceSheet.keys.title') }}
              </h3>
              <p class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('sourceSheet.keys.lead', { scope: USAGE_REPORT_SCOPE }) }}
              </p>
            </div>
            <ul v-if="linked.length" class="flex flex-col gap-2">
              <li
                v-for="item in linked"
                :key="item.id"
                class="flex items-center justify-between gap-2"
              >
                <SourceKeyChip :item="item" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  :disabled="keyPending"
                  :aria-label="
                    t('sourceSheet.keys.withdrawNamed', { name: item.key?.name ?? item.id })
                  "
                  @click="withdraw(item.id)"
                >
                  {{ t('sourceSheet.keys.withdraw') }}
                </Button>
              </li>
            </ul>
            <p v-else class="text-xs text-muted-foreground">{{ t('sources.keys.none') }}</p>

            <div v-if="choices.length" class="flex items-center gap-2">
              <select
                v-model="chosen"
                :class="fieldVariants({ class: 'min-w-0 flex-1' })"
                :aria-label="t('sourceSheet.keys.choose')"
              >
                <option value="" disabled>{{ t('sourceSheet.keys.choose') }}</option>
                <option v-for="choice in choices" :key="choice.id" :value="choice.id">
                  {{ choice.name }} · {{ choice.prefix }}…
                </option>
              </select>
              <Button
                type="button"
                variant="outline"
                :disabled="!chosen || keyPending"
                @click="linkKey"
              >
                {{ t('sourceSheet.keys.link') }}
              </Button>
            </div>
            <p v-else class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('sourceSheet.keys.noneToLink', { scope: USAGE_REPORT_SCOPE }) }}
              <NuxtLink
                v-if="apiKeysPage"
                :to="apiKeysPage"
                class="focus-ring rounded-sm font-medium text-foreground underline"
              >
                {{ t('sourceSheet.keys.apiKeys') }}
              </NuxtLink>
            </p>
          </section>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
          <Button type="button" variant="outline" @click="emit('close')">{{
            t('sourceSheet.cancel')
          }}</Button>
          <Button type="submit" :disabled="pending">
            {{ t(stored ? 'sourceSheet.save' : 'sourceSheet.create') }}
          </Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
