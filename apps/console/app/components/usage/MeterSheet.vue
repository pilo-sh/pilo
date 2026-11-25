<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import {
  METER_DESCRIPTION_MAX_LENGTH,
  METER_KEY_PATTERN,
  METER_UNIT_MAX_LENGTH,
} from '~/console.constants';
import type { MeterEditInput, UsageMeter } from '~/console.types';

// The sheet of a meter, over the meters. A new one: its key and unit (both fixed) and a
// description. An existing one: its description, and whether it is active (an inactive meter
// refuses new events).
const props = defineProps<{ stored?: UsageMeter }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const { create, update } = useUsageMeters();

const open = ref(true);
const key = ref('');
const unit = ref('');
const description = ref(props.stored?.description ?? '');
const active = ref(props.stored?.active ?? true);
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);

function problems(): string[] {
  const typedUnit = unit.value.trim();
  return [
    ...(props.stored || METER_KEY_PATTERN.test(key.value.trim()) ? [] : ['key']),
    ...(props.stored || (typedUnit && typedUnit.length <= METER_UNIT_MAX_LENGTH) ? [] : ['unit']),
    ...(description.value.length <= METER_DESCRIPTION_MAX_LENGTH ? [] : ['description']),
  ];
}

function changes(stored: UsageMeter): MeterEditInput {
  const edit: MeterEditInput = {};
  const text = description.value.trim() || null;
  if (text !== stored.description) {
    edit.description = text;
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
      : await create({
          key: key.value.trim(),
          unit: unit.value.trim(),
          description: description.value.trim() || null,
        });
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.code === 'METER_KEY_TAKEN' ? ['key'] : answer.fields;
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
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em] break-all">
              {{ stored ? stored.key : t('meterSheet.newTitle') }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{
                stored ? t('meterSheet.editLead', { unit: stored.unit }) : t('meterSheet.newLead')
              }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('meterSheet.close')"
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
                <label for="meter-key" class="text-xs leading-[1.4] font-medium">{{
                  t('meterSheet.key')
                }}</label>
                <Input
                  id="meter-key"
                  v-model="key"
                  class="font-mono"
                  maxlength="64"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="api.calls"
                  aria-describedby="meter-key-hint"
                  :aria-invalid="refused.includes('key') || undefined"
                />
              </div>
              <div class="flex flex-col gap-1.5">
                <label for="meter-unit" class="text-xs leading-[1.4] font-medium">{{
                  t('meterSheet.unit')
                }}</label>
                <Input
                  id="meter-unit"
                  v-model="unit"
                  class="font-mono"
                  :maxlength="METER_UNIT_MAX_LENGTH"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="call"
                  aria-describedby="meter-key-hint"
                  :aria-invalid="refused.includes('unit') || undefined"
                />
              </div>
            </div>
            <p id="meter-key-hint" class="text-xs text-muted-foreground">
              {{ t('meterSheet.keyHint') }}
            </p>
          </div>

          <FormField
            id="meter-description"
            v-slot="{ describedby }"
            :label="t('meterSheet.description')"
            :hint="t('meterSheet.descriptionHint')"
          >
            <textarea
              id="meter-description"
              v-model="description"
              :class="fieldVariants({ class: 'h-auto min-h-20 py-2' })"
              :maxlength="METER_DESCRIPTION_MAX_LENGTH"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('description') || undefined"
            />
          </FormField>

          <div v-if="stored" class="flex items-start gap-3 border-t border-border pt-4.5">
            <ConsoleSwitch
              v-model="active"
              labelledby="meter-active"
              describedby="meter-active-hint"
            />
            <div class="flex flex-col gap-0.5">
              <p id="meter-active" class="text-[13px] font-medium">{{ t('meterSheet.active') }}</p>
              <p id="meter-active-hint" class="text-xs leading-[1.45] text-muted-foreground">
                {{ t('meterSheet.activeHint') }}
              </p>
            </div>
          </div>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
          <Button type="button" variant="outline" @click="emit('close')">{{
            t('meterSheet.cancel')
          }}</Button>
          <Button type="submit" :disabled="pending">
            {{ t(stored ? 'meterSheet.save' : 'meterSheet.create') }}
          </Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
